import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef, watch } from 'vue'
import { ChangeLog } from '@/services/map/recorder'
import {
  BROKER_ID,
  buildSystemMap,
  DASHBOARD_ID,
  networkRoute,
  type MapLine,
  type MapStation,
} from '@/services/map/systemMap'
import { visualText } from '@/services/map/values'
import type { SerialOutputLine } from '@/services/serialBuffer'
import type { LivePinReading, SimPacketRow, SimStationState } from '@/sim/simTypes'
import { useEditorStore } from './editor'
import { useNetworkStore } from './network'
import { useProjectStore } from './project'
import { useSimulationStore } from './simulation'

/** What the map shows at one moment. Station ids, line ids and texts. */
export interface MapFrame {
  readonly values: Readonly<Record<string, string>>
  readonly levels: Readonly<Record<string, LivePinReading>>
  readonly faults: Readonly<Record<string, string>>
}

/** A message that was really sent, and the lines it travelled. */
export interface MapMessage {
  readonly seq: number
  readonly t: bigint
  readonly route: readonly { readonly lineId: string; readonly reverse: boolean }[]
  readonly type: string
  readonly text: string
  readonly from: string
  readonly to: string
  readonly failed: boolean
}

export interface MapSerialLine {
  readonly t: bigint
  readonly boardId: string
  readonly text: string
}

const EMPTY: MapFrame = { values: {}, levels: {}, faults: {} }
/** How often the map takes a sample of the running simulation. */
const SAMPLE_MS = 100
const MAX_EVENTS = 20_000
const SECOND = 1_000_000_000n
const BROKER_HOST = 'broker.skema.local'

const LINK_FAULTS: Partial<Record<SimStationState['status'], string>> = {
  no_ap: 'No router with that name in range. Check the network name in the sketch.',
  wrong_password: 'Wrong Wi-Fi password. The router and the sketch differ.',
  connection_lost: 'Connection lost. The router is off or too far away.',
}

const short = (text: string, max = 26) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

/** The live map: the project as stations and lines, its state now, and everything that happened. */
export const useSystemMapStore = defineStore('systemMap', () => {
  const projectStore = useProjectStore()
  const simulation = useSimulationStore()
  const network = useNetworkStore()
  const editor = useEditorStore()

  const showPower = ref(false)
  /** Boards the person folded or unfolded, against how the map starts. */
  const flipped = ref<ReadonlySet<string>>(new Set())
  const services = shallowRef<readonly string[]>([])
  const routerOf = shallowRef<Readonly<Record<string, string | null>>>({})

  const dashboard = computed(() => projectStore.project.dashboard)
  const widgets = computed(() => dashboard.value?.widgets ?? [])
  const source = computed(() => ({
    parts: projectStore.parts,
    wires: projectStore.wires,
    dashboard: dashboard.value,
  }))
  /** A big system starts with one station per board. */
  const folded = computed<ReadonlySet<string>>(() => {
    const { stations } = buildSystemMap(source.value)
    const boards = stations.filter((s) => s.kind === 'board').map((s) => s.id)
    const isBig = boards.length >= 3 && stations.length > 24
    return new Set(boards.filter((id) => isBig !== flipped.value.has(id)))
  })
  const options = computed(() => ({
    power: showPower.value,
    services: services.value,
    routerOf: routerOf.value,
  }))
  /** The whole system, whatever is folded on the map: this is what gets recorded. */
  const full = computed(() => buildSystemMap(source.value, options.value))
  const map = computed(() =>
    folded.value.size === 0
      ? full.value
      : buildSystemMap(source.value, { ...options.value, folded: folded.value }),
  )
  const stationById = computed(() => new Map(map.value.stations.map((s) => [s.id, s])))

  function toggleFold(boardId: string) {
    const next = new Set(flipped.value)
    if (!next.delete(boardId)) next.add(boardId)
    flipped.value = next
  }

  // --- recording ---------------------------------------------------------------------------

  const values = markRaw(new ChangeLog<string>())
  const readings = markRaw(new ChangeLog<LivePinReading | null>())
  const linkFaults = markRaw(new ChangeLog<string>())
  const messages = shallowRef<readonly MapMessage[]>([])
  const serial = shallowRef<readonly MapSerialLine[]>([])
  /** Length of the recording. */
  const recordedNs = ref(0n)
  /** Counts up with every sample, for views that read the logs. */
  const samples = ref(0)
  /** The moment being looked at; null = now. */
  const cursorNs = ref<bigint | null>(null)

  const liveFrame = shallowRef<MapFrame>(EMPTY)
  const rates = shallowRef<Readonly<Record<string, number>>>({})

  function clear() {
    values.clear()
    readings.clear()
    linkFaults.clear()
    readingKey.clear()
    messages.value = []
    serial.value = []
    heard = []
    services.value = []
    recordedNs.value = 0n
    cursorNs.value = null
    rates.value = {}
    liveFrame.value = EMPTY
    samples.value++
  }

  function stationValue(station: MapStation): string {
    const { id } = station
    switch (station.kind) {
      case 'router': {
        const router = network.state?.routers.find((r) => r.id === id)
        if (!router) return ''
        return router.enabled ? router.ssid : 'Off'
      }
      case 'broker': {
        const topics = network.state?.topics ?? []
        if (topics.length === 0) return ''
        return short(topics.reduce((a, b) => (b.atNs > a.atNs ? b : a)).topic)
      }
      case 'dashboard': {
        const count = widgets.value.length
        return count === 1 ? '1 widget' : `${count} widgets`
      }
      case 'service': {
        const last = messages.value.findLast((m) => m.from === id || m.to === id)
        return last ? short(last.text) : ''
      }
      case 'board': {
        const lines = simulation.serialLinesByBoardId[id]
        const last = lines?.[lines.length - 1]?.text.trim()
        return last ? short(last) : 'Running'
      }
    }
    const part = projectStore.parts.find((p) => p.id === id)
    if (!part) return ''
    if (station.kind === 'input') {
      const partId = part.partId
      if (partId.startsWith('button_')) {
        return simulation.pressedButtonIds.has(id) ? 'Pressed' : 'Released'
      }
      if (partId.startsWith('pot_')) return `${Math.round(simulation.getPotRatio(id) * 100)}%`
      if (partId === 'touch_ttp223') return simulation.touchedPartIds.has(id) ? 'Touched' : 'Free'
      const tile = simulation.getSensorTelemetry(part)?.tiles[0]
      if (tile) return tile.unit ? `${tile.value} ${tile.unit}` : tile.value
    }
    const text = visualText(simulation.partVisualByPartId[id])
    if (text) return text
    const brightness = simulation.ledBrightnessByPartId[id]
    if (brightness !== undefined) return visualText({ kind: 'led', brightness })
    return ''
  }

  function lineReading(line: MapLine): LivePinReading | null {
    for (const pin of line.pins) {
      const reading = simulation.livePinReadingsByPartId[pin.partInstanceId]?.[pin.pinId]
      if (reading) return reading
    }
    return null
  }

  function lineFault(line: MapLine): string {
    if (line.signal !== 'network') return ''
    const station = network.stationsById[line.from]
    if (station) {
      if (station.linkCut) return 'Disconnected with the board’s Disconnect switch.'
      return LINK_FAULTS[station.status] ?? ''
    }
    const router = network.state?.routers.find((r) => r.id === line.from)
    return router && !router.enabled ? 'The router is off.' : ''
  }

  /** Readings are new objects in every snapshot: compare their text. */
  const readingKey = new Map<string, string>()

  /** Takes the state of the running simulation into the recording and the live map. */
  function sample() {
    if (simulation.status === 'idle') return
    const t = simulation.simTimeNs
    const frame = {
      values: {} as Record<string, string>,
      levels: {} as Record<string, LivePinReading>,
      faults: {} as Record<string, string>,
    }
    for (const station of full.value.stations) {
      const value = stationValue(station)
      frame.values[station.id] = value
      values.push(station.id, t, value)
    }
    for (const line of full.value.lines) {
      const reading = lineReading(line)
      if (reading) frame.levels[line.id] = reading
      const key = reading ? `${reading.tone}|${reading.label}` : ''
      if (readingKey.get(line.id) !== key) {
        readingKey.set(line.id, key)
        readings.push(line.id, t, reading)
      }
      const fault = lineFault(line)
      if (fault) frame.faults[line.id] = fault
      linkFaults.push(line.id, t, fault)
    }
    const routers: Record<string, string | null> = {}
    for (const s of network.state?.stations ?? []) if (s.routerId) routers[s.id] = s.routerId
    if (JSON.stringify(routers) !== JSON.stringify(routerOf.value)) routerOf.value = routers

    const count: Record<string, number> = {}
    for (let i = messages.value.length - 1; i >= 0; i--) {
      const message = messages.value[i]!
      if (message.t <= t - SECOND) break
      for (const step of message.route) count[step.lineId] = (count[step.lineId] ?? 0) + 1
    }
    rates.value = count
    liveFrame.value = frame
    recordedNs.value = t
    samples.value++
  }

  function frameAt(t: bigint): MapFrame {
    const frame = {
      values: {} as Record<string, string>,
      levels: {} as Record<string, LivePinReading>,
      faults: {} as Record<string, string>,
    }
    for (const station of full.value.stations) {
      frame.values[station.id] = values.at(station.id, t) ?? ''
    }
    for (const line of full.value.lines) {
      const reading = readings.at(line.id, t)
      if (reading) frame.levels[line.id] = reading
      const fault = linkFaults.at(line.id, t)
      if (fault) frame.faults[line.id] = fault
    }
    return frame
  }

  /** Wiring and rule problems belong to the project, so they show whether it runs or not. */
  const problemFaults = computed(() => {
    const out: Record<string, string> = {}
    for (const p of editor.problems) {
      if (p.severity !== 'error') continue
      if (p.partInstanceId) out[p.partInstanceId] ??= p.message
      if (p.wireId) {
        const line = map.value.lines.find((l) => l.wireIds.includes(p.wireId!))
        if (line) out[line.id] ??= p.message
      }
    }
    return out
  })

  const frame = computed<MapFrame>(() => {
    const base = cursorNs.value === null ? liveFrame.value : frameAt(cursorNs.value)
    return { ...base, faults: { ...problemFaults.value, ...base.faults } }
  })

  function lookAt(t: bigint | null) {
    if (t === null) {
      cursorNs.value = null
      return
    }
    cursorNs.value = t < 0n ? 0n : t > recordedNs.value ? recordedNs.value : t
  }

  // --- feeds -------------------------------------------------------------------------------

  function nodeId(name: string): string {
    if (name === BROKER_HOST) return BROKER_ID
    return projectStore.parts.find((p) => p.name === name || p.id === name)?.id ?? name
  }

  network.onPackets((rows: readonly SimPacketRow[]) => {
    const seen = new Set(services.value)
    const added: MapMessage[] = []
    for (const row of rows) {
      // Joining and leaving Wi-Fi is not a message.
      if (row.type.toUpperCase() === 'WIFI') continue
      const from = nodeId(row.from)
      const to = nodeId(row.to)
      for (const end of [from, to]) {
        const known = end === BROKER_ID || projectStore.parts.some((p) => p.id === end)
        if (!known && seen.size < 6) seen.add(end)
      }
      if (seen.size !== services.value.length) services.value = [...seen]
      const route = networkRoute(map.value, from, to)
      const topic = row.detail?.topic
      if (
        to === BROKER_ID &&
        topic &&
        row.deliveredNs !== null &&
        widgets.value.some((w) => w.topic === topic)
      ) {
        route.push(...networkRoute(map.value, BROKER_ID, DASHBOARD_ID))
      }
      added.push({
        seq: row.seq,
        t: row.sentNs,
        route,
        type: row.type,
        text: topic ?? row.summary,
        from,
        to,
        failed: row.deliveredNs === null,
      })
    }
    if (added.length === 0) return
    const all = [...messages.value, ...added]
    messages.value = all.length > MAX_EVENTS ? all.slice(-MAX_EVENTS) : all
  })

  let heard: MapSerialLine[] = []
  function takeHeard() {
    if (heard.length === 0) return
    const all = [...serial.value, ...heard]
    heard = []
    serial.value = all.length > MAX_EVENTS ? all.slice(-MAX_EVENTS) : all
  }
  simulation.onSerialLine((boardId: string, line: SerialOutputLine) => {
    heard.push({ t: line.timeNs, boardId, text: line.text })
    // Lines come many at a time: copy the list once for all of them.
    if (heard.length === 1) queueMicrotask(takeHeard)
  })

  watch(
    () => simulation.status,
    (status, before) => {
      if (before === 'idle') clear()
      if (status === 'paused') sample()
      if (status === 'idle') {
        liveFrame.value = EMPTY
        rates.value = {}
        routerOf.value = {}
      }
    },
  )

  let lastSampleAt = -Infinity
  watch(
    () => simulation.simTimeNs,
    () => {
      const now = performance.now()
      if (now - lastSampleAt < SAMPLE_MS) return
      lastSampleAt = now
      sample()
    },
  )

  // Another project has nothing to do with this recording.
  watch(
    () => projectStore.project.id,
    () => {
      flipped.value = new Set()
      clear()
    },
  )

  return {
    map,
    full,
    stationById,
    showPower,
    folded,
    toggleFold,
    frame,
    rates,
    messages,
    serial,
    samples,
    recordedNs,
    cursorNs,
    lookAt,
    sample,
    readings,
    values,
  }
})
