import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { ProjectDocument } from '@skema/project-format'
import { format } from 'prettier'
import { expect } from 'vitest'
import { buildTemplate, startTemplate, templateConfig } from '@/sim/templateHarness'
import type { Joints } from '../src/reach'

/*
 * What the page shows comes from the app: the arm's real program in the real simulation, the live map, the
 * shopping list and the number of parts. Write the files again after a change of the robot arm or a new part:
 *   SKEMA_WRITE_WEBSITE=1 npx vitest run --project website
 */

type Motor = { readings: { angleDeg: number } }
const JOINTS = ['joint-base', 'joint-shoulder', 'joint-elbow'] as const

export async function runArm(change?: (doc: ProjectDocument) => void) {
  const doc = buildTemplate('robot-arm')
  change?.(doc)
  const run = await startTemplate(templateConfig(doc, { 'uno-1': 'robot-arm-uno.hex' }))
  const joints = () =>
    JOINTS.map((id) => run.visual<Motor>(id)?.readings.angleDeg ?? 0) as unknown as Joints
  return { doc, run, joints }
}

export async function check(name: string, data: unknown) {
  const file = fileURLToPath(new URL(`../src/data/${name}`, import.meta.url))
  const text = await format(JSON.stringify(data), { parser: 'json', printWidth: 100 })
  if (process.env.SKEMA_WRITE_WEBSITE === '1') writeFileSync(file, text)
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(JSON.parse(text))
}
