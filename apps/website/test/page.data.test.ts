// @vitest-environment node
import { partCatalog } from '@skema/parts'
import { afterAll, it } from 'vitest'
import { buildTemplate, disposeTemplateRuns } from '@/sim/templateHarness'
import { buildGuide } from '@/services/build/buildGuide'
import { layoutSystemMap, stationName } from '@/services/map/layout'
import { buildSystemMap } from '@/services/map/systemMap'
import { projectTemplates } from '@/services/templates'
import { check, runArm } from './record'

afterAll(disposeTemplateRuns)

/** The parts that are shown with a picture. */
const SHELF = [
  'uno',
  'dht22',
  'servo_sg90',
  'esp32_devkit_v1',
  'oled_096_i2c',
  'ultrasonic_hcsr04',
  'stepper_nema17',
  'pi4b',
  'keypad_4x4',
  'soil_capacitive',
  'relay_1ch',
  'pico_w',
  'neopixel_ring_16',
  'rfid_rc522',
  'traffic_light',
  'pump_mini',
]

/** What is left of the run when a line of the map is cut. */
async function runWithout(lineId: string) {
  const line = buildSystemMap(buildTemplate('robot-arm')).lines.find((l) => l.id === lineId)!
  const { doc, run, joints } = await runArm((d) => {
    d.wires = d.wires.filter((w) => !line.wireIds.includes(w.id))
    // The shield has no wires to the Uno: cutting that line pulls it out.
    if (line.wireIds.length === 0) for (const p of d.parts) if (p.id === 'cnc-1') delete p.mount
  })
  const moved = [false, false, false]
  while (run.serial('uno-1').split('put down').length < 2) {
    run.step(100, () => joints().forEach((v, i) => (moved[i] ||= Math.abs(v) > 1)), 20)
  }
  const at =
    run.poses()['disc-1']?.position ?? doc.parts.find((p) => p.id === 'disc-1')!.transform.position
  return { moved, carried: at[2] > 0.12 }
}

it('shows the live map, the shopping list and the parts of the app', async () => {
  const doc = buildTemplate('robot-arm')
  const map = layoutSystemMap(buildSystemMap(doc))
  const lines = await Promise.all(
    map.lines.map(async (l) => ({
      id: l.id,
      from: l.from,
      to: l.to,
      signal: l.signal,
      label: l.label,
      labelAt: l.labelAt,
      labelShown: l.labelShown,
      path: l.path,
      ...(await runWithout(l.id)),
    })),
  )
  const all = [...partCatalog.values()]
  const count = (category: string) => all.filter((p) => p.category === category).length
  await check('page.json', {
    map: {
      width: map.width,
      height: map.height,
      stations: map.stations.map((s) => ({
        id: s.id,
        name: stationName(s),
        x: s.x,
        y: s.y,
        height: s.height,
        text: s.text,
      })),
      lines,
    },
    shopping: buildGuide(doc).shopping,
    steps: buildGuide(doc).steps.length,
    shelf: SHELF.map((id) => ({ id, name: partCatalog.get(id)!.name })),
    counts: {
      parts: all.length,
      boards: count('boards'),
      sensors: count('sensors'),
      projects: projectTemplates.length,
    },
  })
}, 110_000)
