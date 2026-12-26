// @vitest-environment node
import { partCatalog } from '@skema/parts'
import { checkMounts } from '@skema/parts/mounting'
import type { ProjectDocument, Wire } from '@skema/project-format'
import { afterEach, describe, expect, it } from 'vitest'
import { evaluateCircuitErc } from '@/services/ercService'
import {
  buildTemplate,
  disposeTemplateRuns,
  startTemplate,
  templateConfig,
} from './templateHarness'

type Motor = { readings: { steps: number; angleDeg: number } }
const LEFT = [0.1532, 0, -0.1286]
const RIGHT = [0.1532, 0, 0.1286]

afterEach(disposeTemplateRuns)

async function startArm(change?: (doc: ProjectDocument) => void) {
  const doc = buildTemplate('robot-arm')
  change?.(doc)
  const run = await startTemplate(
    templateConfig(doc, { 'uno-1': 'robot-arm-uno.hex', 'uno-2': 'parking-uno.hex' }),
  )
  const place = (id: string) =>
    run.poses()[id]?.position ?? doc.parts.find((p) => p.id === id)!.transform.position
  /** Runs until the board has printed `text` for the nth time. */
  const until = (text: string, nth = 1, each?: () => void) => {
    for (let ms = 0; run.serial('uno-1').split(text).length <= nth; ms += 10) {
      if (ms > 20_000) throw new Error(`"${text}" is not printed: ${run.serial('uno-1')}`)
      run.step(10, each, 10)
    }
  }
  return { run, place, until }
}

/** Within 1 mm: half a microstep of a joint moves the magnet 0.2 mm. */
const near = (at: readonly number[], spot: readonly number[]) =>
  at.forEach((v, i) => expect(Math.abs(v - spot[i]!), `${at}`).toBeLessThan(0.001))

describe('robot arm', () => {
  it('fits together and has no problems in its wiring', () => {
    const doc = buildTemplate('robot-arm')
    expect(checkMounts(doc.parts, partCatalog)).toEqual([])
    expect(evaluateCircuitErc(doc.parts, doc.wires).problems).toEqual([])
  })

  it('carries the disc to the other side and back, and no joint loses a step', async () => {
    const { run, place, until } = await startArm()
    const home = place('magnet-1')
    const wellHome = () => {
      near(place('magnet-1'), home)
      for (const id of ['joint-base', 'joint-shoulder', 'joint-elbow']) {
        expect(run.visual<Motor>(id)!.readings.steps, id).toBe(0)
      }
    }
    until('picked up')
    near(place('disc-1'), LEFT)
    let highest = 0
    until('put down', 1, () => (highest = Math.max(highest, place('disc-1')[1])))
    expect(highest).toBeGreaterThan(0.055)
    near(place('disc-1'), RIGHT)
    until('home')
    wellHome()
    near(place('disc-1'), RIGHT)
    until('home', 2)
    wellHome()
    near(place('disc-1'), LEFT)
  }, 120_000)

  it('leaves the disc where it is when the relay has no power', async () => {
    const supply = (w: Wire) => w.from.partInstanceId === 'relay-1' && w.from.pinId === 'VCC'
    const { run, until } = await startArm((doc) => {
      doc.wires = doc.wires.filter((w) => !supply(w))
    })
    until('put down')
    expect(run.poses()['disc-1']).toBeUndefined()
  }, 120_000)

  it.each(['before', 'after'])(
    'moves too with a second board %s its own',
    async (side) => {
      const { run, place, until } = await startArm((doc) => {
        const second = { ...doc.parts.find((p) => p.id === 'uno-1')!, id: 'uno-2' }
        second.transform = { ...second.transform, position: [-0.4, 0, 0] }
        const device = { ...doc.devices[0]!, id: 'dev-2', partInstanceId: 'uno-2' }
        doc.parts.push(second)
        if (side === 'before') doc.devices.unshift(device)
        else doc.devices.push(device)
      })
      until('picked up')
      near(place('disc-1'), LEFT)
      expect(run.visual<Motor>('joint-base')!.readings.angleDeg).toBeCloseTo(-40, 0)
      expect(run.visual<Motor>('joint-shoulder')!.readings.angleDeg).toBeGreaterThan(20)
    },
    120_000,
  )
})
