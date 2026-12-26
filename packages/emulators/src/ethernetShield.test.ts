import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  HttpMockServer,
  MqttBroker,
  NetworkModel,
  SimScheduler,
  httpRequest,
  type HttpResult,
} from '@skema/sim-core'
import {
  AvrEmulator,
  EthernetShieldNet,
  GuestEmulator,
  W5100,
  createAvrSimDevice,
  type McuEmulator,
} from './index'
import { halBoard } from './guest/halBoards'
import { compileHal, zig } from './guest/halTestKit'
import { createNodeGuestLauncher } from './guest/nodeLauncher'

const __dirname = dirname(fileURLToPath(import.meta.url))

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', `${name}.hex`), 'utf8')
}

function unoR3(hexName: string): AvrEmulator {
  const emu = new AvrEmulator({ mcu: 'atmega328p', deviceId: 'uno' })
  emu.loadHex(fixture(hexName))
  return emu
}

/** An Uno with an Ethernet shield (W5100 on SPI, CS D10) on a router, a broker and an HTTP mock. */
function rig(
  board: string | (McuEmulator & Parameters<typeof createAvrSimDevice>[0]),
  options: { router?: boolean } = {},
) {
  const sched = new SimScheduler({ seed: 1 })
  const net = new NetworkModel({ seed: 1 })
  const broker = new MqttBroker(net)
  const http = new HttpMockServer(net)
  if (options.router !== false) {
    net.upsertAccessPoint({ id: 'router', ssid: 'Skema', position: [0, 0, 0] })
  }
  net.addHost('pc', '10.77.0.9')
  sched.registerDevice(net)
  sched.registerDevice(broker)
  const emu = typeof board === 'string' ? unoR3(board) : board
  const chip = new W5100()
  net.addStation({ id: 'eth', position: [0, 0, 0], wired: true })
  const shield = new EthernetShieldNet({ net, stationId: 'eth', chip })
  emu.registerSpiSlave({
    csPin: 'D10',
    select: () => chip.select(),
    deselect: () => chip.deselect(),
    transfer: (b) => chip.transfer(b),
    idleNs: () => chip.idleNs(),
    reset: () => chip.reset(),
  })
  let serial = ''
  sched.bus.on('uart:tx', (ev) => {
    serial += String.fromCharCode(ev.byte)
  })
  sched.registerDevice(createAvrSimDevice(emu))
  return {
    sched,
    net,
    broker,
    http,
    chip,
    shield,
    emu,
    serial: () => serial,
    run: (ms: number) => sched.runForSync(BigInt(ms) * 1_000_000n),
  }
}

describe('Ethernet shield (W5100 on the Uno)', () => {
  it('the web-server sketch gets a DHCP lease and answers an HTTP client', () => {
    const r = rig('ethernet-webserver-uno')
    // The library waits 560 ms for the chip, then DHCP takes a few round trips.
    r.run(2500)
    expect(r.serial()).toMatch(/IP 192\.168\.\d+\.\d+/)
    const info = r.net.station('eth')
    expect(info.status).toBe('connected')
    expect(info.wired).toBe(true)
    expect(info.ip).toMatch(/^192\.168\./)
    expect(r.chip.macAddress).toBe('de:ad:be:ef:fe:ed')

    let result: HttpResult | null = null
    httpRequest(r.net, 'pc', { method: 'GET', url: `http://${info.ip}/` }, (res) => {
      result = res
    })
    r.run(500)
    const res = result as HttpResult | null
    expect(res?.ok).toBe(true)
    if (res?.ok) {
      expect(res.response.status).toBe(200)
      expect(res.response.body).toContain('Hello from Skema')
    }
    expect(r.serial()).toContain('served')
  }, 60_000)

  it('publishes to the built-in broker with PubSubClient and a static IP', () => {
    const r = rig('ethernet-mqtt-uno')
    const seen: string[] = []
    r.broker.onTopic((t) => seen.push(`${t.topic}=${new TextDecoder().decode(t.payload)}`))
    r.run(4000)
    expect(r.net.station('eth').ip).toBe('192.168.1.177')
    expect(r.serial()).toContain('mqtt up')
    expect(seen).toContain('skema/ethernet/hello=hi from uno')
    expect(r.broker.connectedClients()).toContain('uno-eth')
  }, 60_000)

  it('an EthernetClient resolves a name and gets an answer from the HTTP mock', () => {
    const r = rig('ethernet-client-uno')
    r.http.setRoutes([{ method: 'GET', path: '/time', body: '{"t":42}' }])
    r.run(4000)
    expect(r.serial()).toContain('HTTP/1.1 200 OK')
    expect(r.serial()).toContain('{"t":42}')
    expect(r.serial()).toContain('done')
  }, 60_000)

  it('without a router DHCP fails and the sketch says so', () => {
    const r = rig('ethernet-webserver-uno', { router: false })
    r.run(8000)
    expect(r.serial()).toContain('DHCP failed')
    expect(r.net.station('eth').status).not.toBe('connected')
  }, 60_000)
})

/** The same sketches on the boards of the Uno R4 family, compiled with the same library. */
describe.skipIf(!zig)('Ethernet shield on the Uno R4', { timeout: 180_000 }, () => {
  const guests: GuestEmulator[] = []
  afterEach(() => {
    for (const g of guests.splice(0)) g.dispose()
  })
  async function unoR4(sketch: string, model: 'minima' | 'wifi'): Promise<GuestEmulator> {
    const source = readFileSync(join(__dirname, 'fixtures', sketch, `${sketch}.ino`), 'utf8')
    const guest = new GuestEmulator({
      deviceId: 'uno',
      kind: 'uno-r4-hal',
      profile: halBoard('uno-r4-hal', `uno_r4_${model}`).profile,
      program: await compileHal(sketch, source, `uno-r4-${model}`),
      launcher: createNodeGuestLauncher(),
      seed: 1,
    })
    guests.push(guest)
    return guest
  }

  it.each(['minima', 'wifi'] as const)('%s: the web server gets a lease and answers', async (m) => {
    const r = rig(await unoR4('ethernet-webserver-uno', m))
    r.run(2500)
    expect(r.serial()).toMatch(/IP 192\.168\.\d+\.\d+/)
    expect(r.chip.macAddress).toBe('de:ad:be:ef:fe:ed')
    // Waiting for a visitor is mostly skipped: asked at full speed it is over 70 000 bytes.
    const transfer = vi.spyOn(r.chip, 'transfer')
    r.run(500)
    expect(transfer.mock.calls.length).toBeLessThan(25_000)
    let result: HttpResult | null = null
    const url = `http://${r.net.station('eth').ip}/`
    httpRequest(r.net, 'pc', { method: 'GET', url }, (res) => {
      result = res
    })
    r.run(500)
    const res = result as HttpResult | null
    expect(res?.ok && res.response.body).toContain('Hello from Skema')
  })

  it.each(['minima', 'wifi'] as const)('%s: PubSubClient publishes over the shield', async (m) => {
    const r = rig(await unoR4('ethernet-mqtt-uno', m))
    const seen: string[] = []
    r.broker.onTopic((t) => seen.push(`${t.topic}=${new TextDecoder().decode(t.payload)}`))
    r.run(4000)
    expect(r.net.station('eth').ip).toBe('192.168.1.177')
    expect(seen).toContain('skema/ethernet/hello=hi from uno')
  })

  it('an EthernetClient resolves a name and reads the answer', async () => {
    const r = rig(await unoR4('ethernet-client-uno', 'minima'))
    r.http.setRoutes([{ method: 'GET', path: '/time', body: '{"t":42}' }])
    r.run(4000)
    expect(r.serial()).toContain('{"t":42}')
    expect(r.serial()).toContain('done')
  })
})
