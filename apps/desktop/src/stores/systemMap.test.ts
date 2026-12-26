import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { smartRoomTemplate } from '@/services/templates/smartRoom'
import type { SimPacketRow, SimStationState } from '@/sim/simTypes'
import { useEditorStore } from './editor'
import { useNetworkStore } from './network'
import { useProjectStore } from './project'
import { useSimulationStore } from './simulation'
import { useSystemMapStore } from './systemMap'

const S = 1_000_000_000n

const station = (over: Partial<SimStationState> = {}): SimStationState => ({
  id: 'esp-1',
  status: 'connected',
  routerId: 'router-1',
  ssid: 'Home',
  ip: '192.168.4.2',
  rssiDbm: -50,
  packetsIn: 0,
  packetsOut: 0,
  linkCut: false,
  ...over,
})

const packet = (seq: number, sentNs: bigint, over: Partial<SimPacketRow> = {}): SimPacketRow => ({
  seq,
  sentNs,
  deliveredNs: sentNs + 1000n,
  from: 'ESP32',
  to: 'broker.skema.local',
  type: 'MQTT',
  summary: 'PUBLISH room/light',
  size: 20,
  retransmits: 0,
  detail: { topic: 'room/light' },
  ...over,
})

async function running() {
  useProjectStore().load(smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }))
  const map = useSystemMapStore()
  const sim = useSimulationStore()
  sim.status = 'running'
  await nextTick()
  return { map, sim, network: useNetworkStore() }
}
const line = (map: ReturnType<typeof useSystemMapStore>, from: string, to: string) =>
  map.map.lines.find((l) => l.from === from && l.to === to)!.id

describe('system map store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('shows blank values until something runs', () => {
    useProjectStore().load(smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }))
    const map = useSystemMapStore()
    expect(map.map.lines.length).toBeGreaterThan(0)
    expect(map.frame.values).toEqual({})
  })

  it('takes values and levels from the running simulation', async () => {
    const { map, sim } = await running()
    sim.partVisualByPartId = { 'relay-1': { kind: 'relay', energized: true, activeContact: 'NO' } }
    sim.livePinReadingsByPartId = { 'esp-1': { D26: { label: 'HIGH', tone: 'high' } } }
    map.sample()
    expect(map.frame.values['relay-1']).toBe('On')
    expect(map.values.changes('relay-1').at(-1)?.value).toBe('On')
    expect(map.frame.levels[line(map, 'esp-1', 'relay-1')]).toEqual({ label: 'HIGH', tone: 'high' })
  })

  it('goes back to an earlier moment and returns to live', async () => {
    const { map, sim } = await running()
    const relay = (on: boolean) => {
      sim.partVisualByPartId = {
        'relay-1': { kind: 'relay', energized: on, activeContact: on ? 'NO' : 'NC' },
      }
    }
    sim.simTimeNs = 1n * S
    relay(false)
    map.sample()
    sim.simTimeNs = 5n * S
    relay(true)
    map.sample()

    map.lookAt(2n * S)
    expect(map.frame.values['relay-1']).toBe('Off')
    map.lookAt(5n * S)
    expect(map.frame.values['relay-1']).toBe('On')
    expect(map.values.changes('relay-1').at(-1)?.value).toBe('On')
    map.lookAt(null)
    expect(map.cursorNs).toBeNull()
    expect(map.frame.values['relay-1']).toBe('On')
    expect(map.values.changes('relay-1').at(-1)?.value).toBe('On')
  })

  it('keeps the recording after Stop and starts a new one on Run', async () => {
    const { map, sim } = await running()
    sim.simTimeNs = 3n * S
    sim.partVisualByPartId = { 'relay-1': { kind: 'relay', energized: true, activeContact: 'NO' } }
    map.sample()
    sim.status = 'idle'
    await nextTick()
    expect(map.frame.values).toEqual({})
    expect(map.recordedNs).toBe(3n * S)
    map.lookAt(3n * S)
    expect(map.frame.values['relay-1']).toBe('On')
    expect(map.values.changes('relay-1').at(-1)?.value).toBe('On')
    sim.status = 'compiling'
    await nextTick()
    expect(map.recordedNs).toBe(0n)
    expect(map.cursorNs).toBeNull()
  })

  it('sends a real message along its lines, on to the dashboard when a widget shows its topic', async () => {
    const { map, network } = await running()
    network.apply(undefined, [packet(1, 1n * S)])
    const [message] = map.messages
    expect(message!.route.map((r) => r.lineId)).toEqual([
      line(map, 'esp-1', 'router-1'),
      line(map, 'router-1', 'broker'),
      line(map, 'broker', 'dashboard'),
    ])
    expect(message!.text).toBe('room/light')
    network.apply(undefined, [packet(2, 2n * S, { detail: { topic: 'other' } })])
    expect(map.messages[1]!.route).toHaveLength(2)
  })

  it('records messages also while the message list is paused', async () => {
    const { map, network } = await running()
    network.setPaused(true)
    network.apply(undefined, [packet(1, 1n * S)])
    expect(map.messages).toHaveLength(1)
  })

  it('counts messages of the last second for a busy line', async () => {
    const { map, network, sim } = await running()
    const busy = Array.from({ length: 14 }, (_, i) => packet(i, BigInt(i) * 100_000_000n))
    network.apply(undefined, [...busy])
    sim.simTimeNs = 1_350_000_000n
    map.sample()
    expect(map.rates[line(map, 'esp-1', 'router-1')]).toBe(10)
  })

  it('breaks the line at the failed link and says why', async () => {
    const { map, network } = await running()
    const wifi = line(map, 'esp-1', 'router-1')
    network.apply(
      { routers: [], stations: [station({ status: 'wrong_password' })], topics: [], clients: [] },
      undefined,
    )
    map.sample()
    expect(map.frame.faults[wifi]).toBe('Wrong Wi-Fi password. The router and the sketch differ.')
    network.apply({ routers: [], stations: [station()], topics: [], clients: [] }, undefined)
    map.sample()
    expect(map.frame.faults[wifi]).toBeUndefined()
  })

  it('marks a part with a wiring problem, also when nothing runs', () => {
    useProjectStore().load(smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }))
    const map = useSystemMapStore()
    useEditorStore().setErcProblems([
      { id: 'x', partInstanceId: 'pir-1', severity: 'error', message: 'No ground.' },
    ])
    expect(map.frame.faults['pir-1']).toBe('No ground.')
  })

  it('records the parts of a folded board too', async () => {
    const { map, sim } = await running()
    const id = line(map, 'esp-1', 'relay-1')
    map.toggleFold('esp-1')
    expect(map.map.stations.find((s) => s.id === 'relay-1')).toBeUndefined()
    sim.livePinReadingsByPartId = { 'esp-1': { D26: { label: 'HIGH', tone: 'high' } } }
    sim.partVisualByPartId = { 'relay-1': { kind: 'relay', energized: true, activeContact: 'NO' } }
    map.sample()
    expect(map.readings.changes(id).at(-1)?.value).toEqual({ label: 'HIGH', tone: 'high' })
    expect(map.values.changes('relay-1').at(-1)?.value).toBe('On')
  })

  it('folds and unfolds a board', () => {
    useProjectStore().load(smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' }))
    const map = useSystemMapStore()
    map.toggleFold('esp-1')
    expect(map.map.stations.find((s) => s.id === 'pir-1')).toBeUndefined()
    map.toggleFold('esp-1')
    expect(map.map.stations.find((s) => s.id === 'pir-1')).toBeDefined()
  })

  it('starts a big system with one station per board, and opens the one you ask for', () => {
    const one = smartRoomTemplate.build({ id: 'p', now: '2026-01-01T00:00:00.000Z' })
    const copies = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    const project = useProjectStore()
    project.load({
      ...one,
      parts: copies.flatMap((c) => one.parts.map((p) => ({ ...p, id: `${p.id}-${c}` }))),
      wires: copies.flatMap((c) =>
        one.wires.map((w) => ({
          ...w,
          id: `${w.id}-${c}`,
          from: { ...w.from, partInstanceId: `${w.from.partInstanceId}-${c}` },
          to: { ...w.to, partInstanceId: `${w.to.partInstanceId}-${c}` },
        })),
      ),
    })
    const map = useSystemMapStore()
    const ids = () => map.map.stations.map((s) => s.id)
    expect(ids()).toContain('esp-1-a')
    expect(ids()).not.toContain('pir-1-a')
    map.toggleFold('esp-1-a')
    expect(ids()).toContain('pir-1-a')
    expect(ids()).not.toContain('pir-1-b')
    map.toggleFold('esp-1-a')
    expect(ids()).not.toContain('pir-1-a')
  })
})
