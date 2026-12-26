// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createNodeGuestLauncher } from '@skema/emulators/node-guest-launcher'
import { partCatalog } from '@skema/parts'
import { IDENTITY_TRANSFORM, type PartInstance, type Wire } from '@skema/project-format'
import { afterEach, describe, expect, it } from 'vitest'
import { SimSessionCore } from './simSessionCore'
import type { SimBoardConfig, SimSessionConfig, SimSnapshot } from './simTypes'

/*
 * The boards of 0.4.0 in one circuit: a XIAO RP2040 talks to an Uno R4 WiFi, which passes the text
 * on to an ESP32-C3. The sketches are beside their .wasm files (`build.mjs --board <board>`).
 */

const here = dirname(fileURLToPath(import.meta.url))
const file = (path: string) => new Uint8Array(readFileSync(join(here, path)))

function part(id: string, partId: string, properties = {}): PartInstance {
  return { id, partId, name: id, transform: IDENTITY_TRANSFORM, properties, pinLabels: {} }
}
const wire = (id: string, a: [string, string], b: [string, string]): Wire => ({
  id,
  from: { partInstanceId: a[0], pinId: a[1] },
  to: { partInstanceId: b[0], pinId: b[1] },
  color: '#22aa55',
  bends: [],
})

const withoutUndefined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

function session(parts: PartInstance[], wires: Wire[], boards: SimBoardConfig[]): SimSessionCore {
  const manifests = [...new Set(parts.map((p) => p.partId))].map((id) => partCatalog.get(id)!)
  const world = {
    environment: { temperatureC: 22, humidityPct: 50, lightLux: 300 },
    scene: { models: [] },
  }
  return new SimSessionCore(
    {
      ...{ seed: 1, parts, wires, boards, manifests, world, contacts: [], customBehaviours: [] },
      ...{ pressedButtons: [], potRatios: {}, benchSupplies: {} },
    } as unknown as SimSessionConfig,
    { guestLauncher: createNodeGuestLauncher() },
  )
}

let core: SimSessionCore | null = null
afterEach(() => core?.dispose())

describe('new boards together', () => {
  it('the ESP32-S3 shows the colour of its LED', () => {
    const board: SimBoardConfig = {
      ...{ id: 's3', partId: 'esp32_s3_devkitc', mcu: 'esp32-hal', hex: '' },
      wasm: file('fixtures/new-boards/s3-rgb.wasm'),
    }
    core = session([part(board.id, board.partId)], [], [board])
    const after = (ms: number) => {
      core!.stepSlices(ms)
      return core!.takeSnapshot().boardLeds!.s3!
    }
    const orange = after(50)
    expect(orange.rgb).toEqual([1, 0.5, 0])
    expect(orange.l13).toBeCloseTo(0.5, 1)
    const plain = after(100)
    expect(plain.l13).toBe(1)
    expect(plain.rgb).toBeUndefined()
    expect(after(100).l13).toBe(0)
  })

  it('the Uno R4 puts a steady voltage on A0', () => {
    const board: SimBoardConfig = {
      ...{ id: 'r4', partId: 'uno_r4_minima', mcu: 'uno-r4-hal', hex: '' },
      wasm: file('fixtures/new-boards/r4-dac.wasm'),
    }
    core = session(
      [
        part(board.id, board.partId),
        part('led', 'led_5mm'),
        part('r', 'resistor', { resistance_ohm: 220 }),
        part('fan', 'fan_5v_40mm'),
      ],
      [
        wire('a', ['r4', 'A0'], ['r4', 'A1']),
        wire('d', ['r4', 'A0'], ['r4', 'D2']),
        wire('l1', ['r4', 'A0'], ['r', '1']),
        wire('l2', ['r', '2'], ['led', 'anode']),
        wire('l3', ['led', 'cathode'], ['r4', 'GND_1']),
        wire('m1', ['r4', 'A0'], ['fan', 'positive']),
        wire('m2', ['fan', 'negative'], ['r4', 'GND_2']),
      ],
      [board],
    )
    let last: SimSnapshot = core.takeSnapshot()
    let serial = ''
    const at = (ms: number) => {
      for (let i = 0; i < ms / 10; i++) {
        core!.stepSlices(10)
        const snap = core!.takeSnapshot()
        for (const c of snap.uart) serial += String.fromCharCode(...c.bytes)
        last = { ...last, ...withoutUndefined(snap) }
      }
      const fan = last.visuals!.fan as { volts: number }
      return { pin: last.pinReadings!.r4!.A0!.label, led: last.leds!.led!, fan: fan.volts }
    }
    const half = at(90)
    const low = at(100)
    const high = at(100)
    at(50)
    expect([half.pin, low.pin, high.pin]).toEqual(['2.50 V', '1.00 V', 'HIGH'])
    // 1 V does not light a red LED; 2.5 V does, less than 5 V.
    expect(low.led).toBe(0)
    expect(half.led).toBeGreaterThan(0)
    expect(high.led).toBeGreaterThan(half.led)
    expect([half.fan, low.fan, high.fan]).toEqual([2.5, 1, 5])
    // What A1 measures (10 bit, 5 V) and what D2 reads: 1 V is LOW.
    const lines = serial.trim().split('\r\n')
    expect(lines.map((l) => Number(l.split(' ')[1]))).toEqual([1, 0, 1])
    const volts = lines.map((l) => (Number(l.split(' ')[0]) / 1023) * 5)
    for (const [i, v] of [2.5, 1, 5].entries()) expect(volts[i]).toBeCloseTo(v, 1)
  })

  it('pass serial text along and light their own LEDs', () => {
    const boards: SimBoardConfig[] = [
      {
        ...{ id: 'xiao', partId: 'xiao_rp2040', mcu: 'rp2040', hex: '' },
        uf2: file('../../../../packages/emulators/src/fixtures/rp2040/rom-blink.uf2'),
      },
      {
        ...{ id: 'r4', partId: 'uno_r4_wifi', mcu: 'uno-r4-hal', hex: '' },
        wasm: file('fixtures/new-boards/r4-wifi.wasm'),
      },
      {
        ...{ id: 'c3', partId: 'esp32_c3_supermini', mcu: 'esp32-hal', hex: '' },
        wasm: file('fixtures/new-boards/c3.wasm'),
      },
    ]
    core = session(
      boards.map((b) => part(b.id, b.partId)),
      [
        wire('g1', ['xiao', 'GND'], ['r4', 'GND_1']),
        wire('g2', ['r4', 'GND_2'], ['c3', 'GND']),
        wire('s1', ['xiao', 'D6'], ['r4', 'D0']),
        wire('s2', ['r4', 'D1'], ['c3', 'GPIO20']),
        wire('a', ['r4', '3V3'], ['r4', 'A0']),
      ],
      boards,
    )
    const heard: Record<string, string> = {}
    core.stepSlices(1)
    let last: SimSnapshot = core.takeSnapshot() // the latest of everything that changed
    expect(last.boardLeds!.c3!.l13).toBe(0)
    for (let i = 0; i < 20; i++) {
      for (const c of last.uart) {
        heard[c.boardId] = (heard[c.boardId] ?? '') + String.fromCharCode(...c.bytes)
      }
      core.stepSlices(10)
      last = { ...last, ...withoutUndefined(core.takeSnapshot()) }
    }
    expect(heard.c3).toContain('rom-blink boot')
    // 3.3 V on a 5 V scale of 1023.
    expect(Math.abs(Number.parseInt(heard.r4!, 10) - 675)).toBeLessThan(5)
    expect(last.boardLeds!.c3!.l13).toBe(1)
    const matrix = last.visuals!.r4!.dots!
    expect([matrix.cols, matrix.rows]).toEqual([12, 8])
    expect([...matrix.lit].every((v) => v === 1)).toBe(true)
  })
})
