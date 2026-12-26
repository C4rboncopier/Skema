// @vitest-environment node
import { partCatalog } from '@skema/parts'
import { afterAll, expect, it } from 'vitest'
import { disposeTemplateRuns } from '@/sim/templateHarness'
import { ROBOT_ARM_UNO } from '@/services/templates/robotArmSketch'
import { DISC, reach, type Joints } from '../src/reach'
import { check, runArm } from './record'

const FRAME_MS = 40
const round = (v: number, digits: number) => Number(v.toFixed(digits))

afterAll(disposeTemplateRuns)

/** One trip of the disc, from switching on until the arm is home again. */
async function record() {
  const { doc, run, joints } = await runArm()
  const source = ROBOT_ARM_UNO.split('\n')
  const start = source.findIndex((l) => l.startsWith('void carry('))
  const code = source.slice(start, source.indexOf('}', start) + 1)

  const frames: number[][] = []
  const said: { ms: number; text: string }[] = []
  let ms = 0
  const step = () => {
    if (ms % FRAME_MS === 0) frames.push(joints().map((v) => round(v, 2)))
    run.step(20, undefined, 20)
    ms += 20
    const lines = run.serial('uno-1').split('\r\n').slice(0, -1)
    for (const text of lines.slice(said.length)) said.push({ ms, text })
  }
  // A line of the sketch is done when the arm is where that line sends it, or when it has printed.
  const above = DISC + 60
  const at = (to: Joints) => () => joints().every((v, i) => Math.abs(v - to[i]!) < 0.12)
  const printed = (n: number) => () => said.length >= n
  const plan: (() => boolean)[] = [
    at(reach(-40, above)),
    at(reach(-40, DISC)),
    printed(1), // magnet on
    printed(1), // delay
    printed(1), // println
    at(reach(-40, above)),
    at(reach(40, above)),
    at(reach(40, DISC)),
    printed(2),
    printed(2),
    printed(2),
    at(reach(40, above)),
    at([0, 0, 0]),
    printed(3),
  ]
  const lines: number[][] = []
  while (joints().every((v) => v === 0)) step()
  plan.forEach((done, i) => {
    lines.push([ms, i + 1])
    while (!done()) {
      step()
      if (ms > 20_000) throw new Error(`the arm never finished "${code[i + 1]}"`)
    }
  })
  for (let i = 0; i < 20; i++) step()
  const disc = run.poses()['disc-1']!.position
  return { doc, code, frames, said, lines, ms, disc: disc.map((v) => round(v, 4)) }
}

const ARM_PARTS = [
  'base-1',
  'joint-base',
  'shoulder-1',
  'joint-shoulder',
  'upper-1',
  'joint-elbow',
  'fore-1',
  'magnet-1',
]

it('shows the run of the real robot arm project', async () => {
  const { doc, disc, ...run } = await record()
  // The disc ends on the other station.
  expect(disc[0]).toBeCloseTo(0.1532, 2)
  expect(disc[2]).toBeCloseTo(0.1286, 2)
  const parts = doc.parts.filter((p) => ARM_PARTS.includes(p.id))
  const kinds = [...new Set(parts.map((p) => p.partId))]
  await check('arm.json', {
    frameMs: FRAME_MS,
    ...run,
    parts,
    catalog: kinds.map((id) => {
      const { seats, mount, gear } = partCatalog.get(id)!
      return { id, seats, mount, gear }
    }),
  })
}, 60_000)
