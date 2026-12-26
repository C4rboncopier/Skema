// Version 0.5.0 in the built app, with real drags and clicks: the question that connects parts which fit,
// stepper motors, servos and relays run by a sketch, and every new part on one table.
//   node tools/check/motion.mjs <app.exe> <screenshot folder> <profile folder> [light|dark]
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, theme] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, limit: 170 })
const { js, until, click, key, mouse } = app
let failed = 0
const check = async (name, body) => {
  try {
    const detail = await body()
    console.log(`ok    ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  } catch (e) {
    failed++
    console.log(`FAIL  ${name} — ${e.message}`)
    await app.shot(`fail-${name.replace(/\W+/g, '-').slice(0, 60)}`)
    await key('Escape')
  }
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what)
}
const run = (name, input) =>
  js(`return store('project').run(${JSON.stringify(name)}, ${JSON.stringify(input)}) ?? null`)
const flat = (x, z, y = 0) => ({ position: [x, y, z], rotation: [0, 0, 0, 1], scale: 1 })
const place = async (id, partId, x, z, properties = {}) => {
  await run('add_part', { id, partId, name: id, transform: flat(x, z) })
  for (const [key, value] of Object.entries(properties)) await run('set_part_property', { id, key, value })
}
const wire = (from, to) => {
  const [a, b] = [from, to].map((ref) => ref.split('.'))
  return run('add_wire', {
    id: `${from}-${to}`,
    from: { partInstanceId: a[0], pinId: a[1] },
    to: { partInstanceId: b[0], pinId: b[1] },
  })
}
const press = (text) =>
  js(`const b = $$('button').find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getClientRects().length)
      b?.click(); return !!b`)
const blank = async () => {
  await js(`if (store('simulation').isEditingLocked) $$('button').find((b) => b.textContent.trim() === 'Stop')?.click()`)
  await sleep(300)
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await click('[data-testid="new-project-blank"]')
  await until(`return !store('projectFiles').newProjectOpen && !store('projectFiles').loadingStep && !store('project').project.parts.length`, 'a blank project')
}
/** Looks at a part from the front; nothing stays selected. */
const look = async (id, shot) => {
  await js(`store('editor').selectPart('${id}')`)
  await key('f')
  await sleep(800)
  await js(`store('editor').selectPart(null)`)
  await sleep(250)
  if (shot) await app.shot(shot)
}
/** Where a point of the room (metres) is on screen. */
const at = (point) =>
  js(`
    const { position: p, target: t } = store('project').project.scene.camera
    const r = tid('viewport-3d').querySelector('canvas').getBoundingClientRect()
    const sub = (a, b) => a.map((v, i) => v - b[i])
    const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
    const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
    const unit = (a) => a.map((v) => v / Math.hypot(...a))
    const f = unit(sub(t, p)), s = unit(cross(f, [0, 1, 0])), u = cross(s, f)
    const d = sub(${JSON.stringify(point)}, p)
    const scale = r.height / 2 / Math.tan((45 * Math.PI) / 360) / dot(d, f)
    return { x: r.x + r.width / 2 + dot(d, s) * scale, y: r.y + r.height / 2 - dot(d, u) * scale }`)
const drag = async (from, to) => {
  const [a, b] = [await at(from), await at(to)]
  await mouse('mouseMoved', a.x, a.y, { button: 'none' })
  await sleep(120)
  await mouse('mousePressed', a.x, a.y)
  for (let i = 1; i <= 12; i++) {
    await mouse('mouseMoved', a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12, { buttons: 1 })
    await sleep(16)
  }
  await sleep(150)
  await mouse('mouseReleased', b.x, b.y)
  await sleep(350)
}
const part = (id) => js(`return store('project').project.parts.find((p) => p.id === '${id}')`)
const asks = () => js(`return tid('connect-card')?.innerText.replace(/\\s+/g, ' ') ?? null`)

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await sleep(1000)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)
await blank()

await check('a shield dropped next to the Uno asks, and Connect plugs it in', async () => {
  await place('Uno', 'uno', 0, 0)
  await place('Relays', 'shield_relay_4ch', 0.07, -0.14)
  await sleep(1500)
  await look('Uno')
  expect((await asks()) === null, 'it asked before anything was near')
  await js(`store('editor').setActiveTool('select')`)
  await drag([0.07, 0.004, -0.14], [0.06, 0.004, -0.075])
  await app.shot('1-asks')
  const text = await asks()
  expect(text?.startsWith('Connect Relays to Uno?'), `asked ${text}; ${JSON.stringify((await part('Relays')).transform.position)}`)
  await click('[data-testid="connect-yes"]')
  await sleep(500)
  await app.shot('2-connected')
  const { mount } = await part('Relays')
  expect(mount?.hostId === 'Uno', JSON.stringify(mount))
  expect((await asks()) === null, 'the question stayed')
  await js(`store('project').undo()`)
  expect(!(await part('Relays')).mount, 'one undo did not take it off')
  return text
})

await check('the side panel offers it from any distance', async () => {
  await run('move_part', { id: 'Relays', transform: flat(0.3, 0.1) })
  await js(`store('editor').selectPart('Relays'); store('editor').openPartTab('about')`)
  await click('[data-testid="connect-section"] button')
  await sleep(300)
  await app.shot('3-side-panel')
  expect((await part('Relays')).mount?.hostId === 'Uno', 'not mounted')
})

await check('a stepper motor put next to its driver gets its five wires', async () => {
  await blank()
  await place('Driver', 'driver_uln2003', 0, 0)
  await place('Motor', 'stepper_28byj48', 0.32, 0)
  await sleep(1200)
  await run('move_part', { id: 'Motor', transform: flat(0.12, 0.02) })
  await js(`store('connect').putDown('Motor')`)
  await sleep(300)
  await look('Motor', '4-motor-asks')
  await click('[data-testid="connect-yes"]')
  await sleep(500)
  await app.shot('5-motor-wired')
  const wires = await js(`return store('project').project.wires.map((w) => w.from.pinId + '>' + w.to.pinId).join()`)
  expect(wires === 'A>OUTA,B>OUTB,C>OUTC,D>OUTD,COM>COM', wires)
})

const SKETCH = `#include <Servo.h>
#include <Stepper.h>
Stepper geared(2048, 9, 11, 10, 12);
void setup() {
  Serial.begin(115200);
  for (int p = 2; p <= 8; p++) pinMode(p, OUTPUT);
  pinMode(A0, OUTPUT);
  digitalWrite(5, HIGH); digitalWrite(6, HIGH); digitalWrite(7, HIGH);
  geared.setSpeed(12);
}
void loop() {
  for (int i = 0; i < 50; i++) {
    for (int p = 2; p <= 4; p++) { digitalWrite(p, HIGH); delayMicroseconds(500); digitalWrite(p, LOW); }
    delay(2);
  }
  digitalWrite(A0, !digitalRead(A0));
  Serial.println(digitalRead(A0));
}
`
await check('three axes on a CNC shield, a relay and its lamp, run by a sketch', async () => {
  await blank()
  await place('uno', 'uno', 0, 0)
  await run('add_part', { id: 'cnc', partId: 'shield_cnc_v3', name: 'cnc', mountOn: { hostId: 'uno' } })
  await place('psu', 'bench_psu', -0.22, -0.12, { v_set: 12, i_limit: 5 })
  await wire('psu.positive', 'cnc.VMOT')
  await wire('psu.negative', 'cnc.VMOT_GND')
  for (const [i, id] of ['stepper_nema17_short', 'stepper_nema17', 'stepper_nema17_long'].entries()) {
    await place(id, id, 0.13, (i - 1) * 0.08)
    await js(`const c = store('connect'); c.connect(c.offersFor('${id}').find((o) => o.otherId === 'cnc'))`)
  }
  await place('relay', 'relay_2ch', -0.02, 0.1)
  for (const w of [['relay.VCC', 'uno.5V'], ['relay.GND', 'uno.GND_1'], ['relay.IN1', 'uno.A0']]) await wire(...w)
  await sleep(1200)
  await js(`store('compiler').updateBoardSource(store('project').project.parts[0], ${JSON.stringify(SKETCH)}, true)`)
  await press('Run')
  await until(`return store('simulation').status === 'running'`, 'the run', 60_000)
  await sleep(1500)
  const read = () =>
    js(`const v = store('simulation').partVisualByPartId
      return { x: v.cnc?.readings?.stepsX, note: v.cnc?.readings?.note ?? '', steps: ['stepper_nema17_short', 'stepper_nema17', 'stepper_nema17_long'].map((id) => v[id]?.readings?.steps) }`)
  const before = await read()
  await look('stepper_nema17', '6-axes')
  await look('cnc', '7-cnc')
  const after = await read()
  expect(after.note === '', after.note)
  expect(after.steps.every((n, i) => n > before.steps[i] + 50), JSON.stringify([before, after]))
  return `${before.steps} -> ${after.steps} steps`
})

await check('every new part on a table, moved by its own controls', async () => {
  await blank()
  const ids = await js(`return [...new Set($$('body') && ${JSON.stringify([
    ...['stepper_28byj48', 'stepper_28byj_a', 'stepper_28byj_b', 'stepper_28byj_c', 'stepper_28byj_d'],
    ...['stepper_nema17_short', 'stepper_nema17', 'stepper_nema17_long', 'servo_360', 'motor_n20', 'electromagnet'],
    ...['driver_uln2003', 'driver_uln2003_mini', 'driver_a4988', 'driver_drv8825', 'driver_tb6612', 'driver_tb6600', 'driver_pca9685'],
    ...['relay_srd05', 'relay_ssr', 'relay_1ch', 'relay_2ch', 'relay_4ch', 'relay_8ch', 'shield_cnc_v3'],
    ...['button_arcade', 'button_estop', 'switch_rocker', 'keypad_1x4', 'seg7_8digit_max7219', 'rgb_led_module'],
    ...['flex_sensor', 'fsr402', 'as5600', 'qmc5883l', 'max6675', 'mlx90614', 'ir_distance_gp2y0a21'],
    ...['radar_rcwl0516', 'endstop_optical', 'endstop_mechanical', 'rtc_ds3231', 'soil_capacitive'],
  ])})]`)
  for (const [i, id] of ids.entries()) await place(id, id, (i % 9) * 0.12 - 0.48, Math.floor(i / 9) * 0.13 - 0.26)
  await place('uno', 'uno', 0, 0.42)
  for (const p of ['endstop_optical', 'endstop_mechanical', 'as5600']) {
    await wire(`${p}.VCC`, 'uno.5V').catch(() => {})
  }
  await sleep(3000)
  await js(`store('projectFiles'); store('editor').selectPart('driver_tb6612')`)
  await key('f')
  await sleep(700)
  await js(`store('editor').selectPart(null)`)
  await app.shot('8-table')
  const missing = await js(`return Object.keys(store('editor').modelErrors ?? {}).join()`)
  expect(!missing, `no model: ${missing}`)
  await js(`store('compiler').updateBoardSource(store('project').project.parts.find((p) => p.id === 'uno'), 'void setup() {}\\nvoid loop() {}\\n', true)`)
  await press('Run')
  await until(`return store('simulation').status === 'running'`, 'the run', 60_000)
  await sleep(700)
  const set = (id, control, value) => js(`return store('simulation').setControl('${id}', '${control}', ${JSON.stringify(value)})`)
  const moves = [
    ...[['endstop_mechanical', 'lever', true], ['endstop_optical', 'blocked', true], ['switch_rocker', 'on', true]],
    ...[['button_estop', 'stop', true], ['driver_tb6600', 'sw1', false], ['driver_tb6600', 'sw3', true]],
    ...[['flex_sensor', 'bend', 60], ['as5600', 'angle', 90], ['fsr402', 'force', 10]],
  ]
  const seen = ['endstop_mechanical', 'endstop_optical', 'switch_rocker', 'button_estop', 'driver_tb6600', 'flex_sensor']
  for (const id of seen) await look(id, `9-${id}-a`)
  for (const [id, control, value] of moves) await set(id, control, value)
  await sleep(500)
  for (const id of seen) await look(id, `9-${id}-b`)
  return `${ids.length} parts`
})

console.log(failed ? `${failed} failed` : 'all ok')
if (app.errors.length) console.log('page errors:', app.errors)
app.close()
process.exit(failed ? 1 : 0)
