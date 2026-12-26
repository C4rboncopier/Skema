// @vitest-environment node
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createNodeGuestLauncher } from '@skema/emulators/node-guest-launcher'
import { findMountOffer, mountedTransform } from '@skema/parts/mounting'
import { partCatalog } from '@skema/parts'
import { IDENTITY_TRANSFORM, type PartInstance } from '@skema/project-format'
import { httpRequest, type HttpResult } from '@skema/sim-core'
import { afterEach, describe, expect, it } from 'vitest'
import { SimSessionCore, WIFI_ROUTER_PART_ID } from './simSessionCore'
import type { SimBoardConfig, SimSessionConfig, SimSnapshot } from './simTypes'

/*
 * 9.12 through the session core the sim worker runs: an Uno with an Ethernet shield mounted on it
 * and a router. The shield's W5100 gets a lease, the sketch serves a page, the Network panel's data
 * lists the shield with its MAC and IP.
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURES = join(__dirname, '../../../../packages/emulators/src/fixtures')
const hex = (name: string) => readFileSync(join(FIXTURES, `${name}.hex`), 'utf8')

function part(id: string, partId: string, extra: Partial<PartInstance> = {}): PartInstance {
  return {
    id,
    partId,
    name: id,
    transform: { ...IDENTITY_TRANSFORM },
    properties: {},
    pinLabels: {},
    ...extra,
  } as PartInstance
}

const uno = (sketch: string): SimBoardConfig => ({
  ...{ id: 'uno-1', partId: 'uno', mcu: 'atmega328p' },
  hex: hex(sketch),
})
/** `ethernet-webserver-uno.ino` built with `build.mjs --board uno-r4-minima`. */
const unoR4 = (): SimBoardConfig => ({
  ...{ id: 'uno-1', partId: 'uno_r4_minima', mcu: 'uno-r4-hal', hex: '' },
  wasm: new Uint8Array(readFileSync(join(__dirname, 'fixtures/new-boards/r4-ethernet.wasm'))),
})

function config(board: SimBoardConfig): SimSessionConfig {
  const offer = findMountOffer(board.partId, 'arduino_r3', partCatalog)!
  const shield = part('eth-1', 'shield_ethernet', {
    transform: mountedTransform({ transform: IDENTITY_TRANSFORM }, offer),
    mount: { hostId: 'uno-1', header: 'arduino_r3' },
  })
  const parts = [
    part('uno-1', board.partId),
    shield,
    part('router-1', WIFI_ROUTER_PART_ID, { properties: { ssid: 'Home' } }),
  ]
  const manifests = [...new Set(parts.map((p) => p.partId))]
    .map((id) => partCatalog.get(id))
    .filter((m) => m !== undefined)
  return {
    seed: 3,
    parts,
    wires: [],
    contacts: [],
    manifests,
    boards: [board],
    customBehaviours: [],
    world: {
      environment: { temperatureC: 22, humidityPct: 50, lightLux: 300 },
      scene: { models: [] },
    },
    pressedButtons: [],
    potRatios: {},
    benchSupplies: {},
  } as unknown as SimSessionConfig
}

const cores: SimSessionCore[] = []
afterEach(() => {
  for (const c of cores.splice(0)) c.dispose()
})

describe('Ethernet shield in a session (9.12)', () => {
  it.each([
    ['Uno', uno('ethernet-webserver-uno')],
    ['Uno R4', unoR4()],
  ])(
    '%s: serves a page and lists the shield with MAC and IP',
    (_, board) => {
      const core = new SimSessionCore(config(board), { guestLauncher: createNodeGuestLauncher() })
      cores.push(core)
      let network: SimSnapshot['network']
      let serial = ''
      const run = (ms: number) => {
        for (let i = 0; i < ms / 100; i++) {
          core.stepSlices(100)
          const snap = core.takeSnapshot()
          if (snap.network) network = snap.network
          for (const u of snap.uart) serial += String.fromCharCode(...u.bytes)
        }
      }
      run(3000)
      expect(serial).toMatch(/IP 192\.168\.\d+\.\d+/)
      const station = network?.stations.find((s) => s.id === 'eth-1')
      expect(station).toMatchObject({
        status: 'connected',
        wired: true,
        mac: 'de:ad:be:ef:fe:ed',
      })
      expect(station?.ip).toMatch(/^192\.168\./)

      let result: HttpResult | null = null
      httpRequest(
        core.network!.net,
        'api.skema.local',
        { method: 'GET', url: `http://${station!.ip}/` },
        (r) => {
          result = r
        },
      )
      run(500)
      const res = result as HttpResult | null
      expect(res?.ok).toBe(true)
      if (res?.ok) expect(res.response.body).toContain('Hello from Skema')
    },
    120_000,
  )

  it('a sketch publishes on MQTT with PubSubClient over the shield', () => {
    const core = new SimSessionCore(config(uno('ethernet-mqtt-uno')), {})
    cores.push(core)
    for (let i = 0; i < 40; i++) core.stepSlices(100)
    const topic = core.network!.broker.topics().find((t) => t.topic === 'skema/ethernet/hello')
    expect(topic && new TextDecoder().decode(topic.payload)).toBe('hi from uno')
  }, 120_000)
})
