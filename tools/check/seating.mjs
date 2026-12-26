// Builds a blinking LED the way a beginner does, with real mouse drags, and checks that parts
// stay in the holes of the breadboard and that wires can be changed.
//   node tools/check/seating.mjs <app.exe> <screenshot folder> <profile folder> [light|dark]
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, theme] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles })
const { js, until, click, key, mouse } = app
let failed = 0
const check = async (name, body) => {
  try {
    const detail = await body()
    console.log(`ok    ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  } catch (e) {
    failed++
    console.log(`FAIL  ${name} — ${e.message}`)
    await app.shot(`fail-${name.replace(/\W+/g, '-')}`)
    await key('Escape')
  }
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what)
}
const run = (name, input) =>
  js(`return store('project').run(${JSON.stringify(name)}, ${JSON.stringify(input)})?.output ?? null`)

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
const drag = async (from, to, { during, held } = {}) => {
  const a = await at(from)
  const b = await at(to)
  await mouse('mouseMoved', a.x, a.y, { button: 'none' })
  await sleep(120)
  await mouse('mousePressed', a.x, a.y)
  for (let i = 1; i <= 12; i++) {
    await mouse('mouseMoved', a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12, { buttons: 1 })
    await sleep(16)
  }
  if (held) await held()
  await sleep(150)
  if (during) await app.shot(during)
  await mouse('mouseReleased', b.x, b.y)
  await sleep(350)
}
const place = (id) =>
  js(`const p = store('project').project.parts.find((p) => p.id === '${id}'); return p.transform`)
/** "led.0>f13": every leg of the LED and the resistor that is in a hole of the breadboard. */
const LEGS = { led: [-0.00127, 0.00127], res: [-0.00508, 0.00508] }
const ROWS = Object.entries({
  a: 0.01397, b: 0.01143, c: 0.00889, d: 0.00635, e: 0.00381,
  f: -0.00381, g: -0.00635, h: -0.00889, i: -0.01143, j: -0.01397,
})
const legs = async () => {
  const board = await place('bb')
  const yaw = (t) => 2 * Math.atan2(t.rotation[1], t.rotation[3])
  const turn = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]
  const out = []
  for (const [id, xs] of Object.entries(LEGS)) {
    const t = await place(id)
    if (Math.abs(t.position[1] - board.position[1] - 0.0085) > 0.0035) continue
    xs.forEach((lx, i) => {
      const [wx, wz] = turn(lx, 0, yaw(t))
      const [x, z] = turn(
        t.position[0] + wx - board.position[0], t.position[2] + wz - board.position[2], -yaw(board))
      const col = x / 0.00254 + 15.5
      const row = ROWS.find(([, rz]) => Math.abs(rz - z) < 0.0003)
      if (row && Math.abs(col - Math.round(col)) < 0.12 && col > 0.5 && col < 30.5)
        out.push(`${id}.${i}>${row[0]}${Math.round(col)}`)
    })
  }
  return out.join(' ')
}
const flat = (x, z, y = 0) => ({ position: [x, y, z], rotation: [0, 0, 0, 1], scale: 1 })

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await sleep(1200)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)
await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
await click('[data-testid="new-project-blank"]')
await until(`return !store('projectFiles').newProjectOpen && !store('projectFiles').loadingStep`, 'a blank project')
await run('add_part', { id: 'uno', partId: 'uno', name: 'Uno R3', transform: flat(-0.09, 0) })
await run('add_part', { id: 'bb', partId: 'breadboard_400', name: 'Breadboard', transform: flat(0.04, 0) })
await run('add_part', { id: 'led', partId: 'led_5mm', name: 'LED', transform: flat(-0.02, 0.07) })
await run('add_part', { id: 'res', partId: 'resistor', name: 'Resistor', transform: flat(0.03, 0.07) })
await sleep(2000)
await js(`store('editor').selectPart('bb')`)
await key('f')
await sleep(900)
await js(`store('editor').selectPart(null)`)
console.log('tool:', await js(`return store('editor').activeTool`))
await app.shot('1-start')

await check('drag the LED into the breadboard with the Select tool', async () => {
  await js(`store('editor').setActiveTool('select')`)
  await drag([-0.02, 0.004, 0.07], [0.03, 0.0085, 0.011], { during: '2-led-over-holes' })
  const l = await legs()
  expect((l.match(/led\./g) ?? []).length === 2, `the LED is not in the holes: ${l}`)
  return l
})
await check('drag the resistor in and turn it with R', async () => {
  await drag([0.03, 0.001, 0.07], [0.055, 0.0085, 0.012], {
    held: () => key('r'),
    during: '3-resistor-turned',
  })
  const l = await legs()
  expect((l.match(/res\./g) ?? []).length === 2, `the resistor is not in the holes: ${l}`)
  const q = (await place('res')).rotation
  expect(Math.abs(q[1]) > 0.6, 'R did not turn it')
  expect((await js(`return store('editor').activeTool`)) === 'select', 'R changed the tool')
  return l
})
let before
await check('drag the breadboard: everything on it goes along', async () => {
  await run('add_wire', { id: 'w1', from: { partInstanceId: 'uno', pinId: 'D13' }, to: { partInstanceId: 'bb', pinId: 'j3' }, color: '#f97316' })
  await sleep(300)
  before = await legs()
  await drag([0.07, 0.0085, 0.0], [0.09, 0.0085, 0.03], { during: '4-board-dragging' })
  const p = (await place('bb')).position
  expect(Math.hypot(p[0] - 0.04, p[2]) > 0.02, `the board did not move (${p})`)
  expect((await legs()) === before, `legs changed: ${await legs()} (was ${before})`)
  await app.shot('5-board-moved')
})
await check('undo puts it all back, redo moves it again', async () => {
  await key('z', { ctrl: true })
  expect((await place('bb')).position[0] === 0.04, 'the board did not go back')
  expect((await legs()) === before, 'legs changed')
  await js(`store('project').redo()`)
  expect((await legs()) === before, 'legs changed after redo')
})
await check('turn the board in Selection: parts turn with it', async () => {
  await js(`store('editor').selectPart('bb')`)
  await click('[aria-label="Rotation (degrees)"]')
  await key('a', { ctrl: true })
  await app.type('30')
  await key('Enter')
  await sleep(400)
  expect((await legs()) === before, `legs changed: ${await legs()}`)
  await app.shot('6-board-turned')
  await js(`store('project').undo()`)
  await sleep(300)
})
await check('move a wire end to another hole', async () => {
  await js(`store('editor').selectWire('w1')`)
  await sleep(300)
  await app.shot('7-wire-handles')
  const bb = (await place('bb')).position
  // Holes j3 and j8 of a 400-hole board: 30 columns, 2.54 mm apart, row j 13.97 mm behind the middle.
  const hole = (col) => [bb[0] + (col - 15.5) * 0.00254, 0.0085, bb[2] - 0.01397]
  await drag([hole(3)[0], 0.0125, hole(3)[2]], hole(8), { during: '8-wire-end' })
  const to = await js(`return store('project').project.wires[0].to.pinId`)
  expect(to === 'j8', `the end is in ${to}`)
})
await check('pull on a wire: the bend is kept', async () => {
  const wire = await js(`return store('project').project.wires[0].bends3d?.length ?? 0`)
  const bb = (await place('bb')).position
  // The middle of the cable is somewhere above the line between its ends: look for it on screen.
  const a = await at([-0.0953, 0.02, -0.024])
  const b = await at([bb[0] - 7.5 * 0.00254, 0.012, bb[2] - 0.01397])
  let found = null
  for (let lift = 0; lift < 140 && !found; lift += 3) {
    const x = (a.x + b.x) / 2
    const y = (a.y + b.y) / 2 - lift
    await mouse('mousePressed', x, y)
    await mouse('mouseMoved', x + 30, y + 25, { buttons: 1 })
    await mouse('mouseMoved', x + 60, y + 50, { buttons: 1 })
    await mouse('mouseReleased', x + 60, y + 50)
    await sleep(120)
    const now = await js(`return store('project').project.wires[0].bends3d?.length ?? 0`)
    if (now > wire) found = lift
    else await js(`store('editor').selectWire('w1')`)
    await sleep(60)
  }
  expect(found !== null, 'no bend was saved')
  await app.shot('9-wire-bend')
})
await check('drag the breadboard power supply onto the rails', async () => {
  const bb = (await place('bb')).position
  await run('add_part', { id: 'psu', partId: 'psu_mb102', name: 'Power supply', transform: flat(bb[0] - 0.03, bb[2] - 0.09) })
  await sleep(1200)
  // A few millimetres off, as a hand would drop it.
  await drag([bb[0] - 0.03, 0.006, bb[2] - 0.09], [bb[0] - 0.0215, 0.0145, bb[2] + 0.003], { during: '10-supply-over-rails' })
  const at = (await place('psu')).position
  await app.shot('11-supply-on-rails')
  expect(Math.abs(at[2] - bb[2]) < 0.0003, `its pins are not over the rails (${((at[2] - bb[2]) * 1000).toFixed(2)} mm off)`)
  expect(at[1] > 0.005, `it lies on the table (${at[1]})`)
  const { rotation } = await place('psu')
  await run('remove_part', { id: 'psu' })
  return `${((at[0] - bb[0]) * 1000).toFixed(2)} mm along the board, turned ${rotation.map((v) => +v.toFixed(2))}`
})
await check('the arrows end in holes too', async () => {
  await js(`store('editor').setActiveTool('move'); store('editor').selectPart('led')`)
  await sleep(400)
  const led = (await place('led')).position
  await app.shot('12-arrows')
  // Take the red arrow (along X): it starts a little to the right of the part.
  const board = (await place('bb')).position
  const start = [led[0] + 0.013, led[1], led[2]]
  await drag(start, [start[0] + 0.0112, start[1], start[2]], { during: '13-arrow-drag' })
  const now = (await place('led')).position
  const l = await legs()
  expect((await place('bb')).position.every((v, i) => Math.abs(v - board[i]) < 1e-6), 'the breadboard moved instead')
  expect(Math.abs(now[0] - led[0]) > 0.002, 'the LED did not move')
  expect((l.match(/led\./g) ?? []).length === 2, `the LED left the holes: ${l}`)
  return `${led[0]} -> ${now[0]}: ${l}`
})
console.log(failed ? `${failed} failed` : 'all ok')
if (app.errors.length) console.log('page errors:', app.errors)
app.close()
process.exit(failed ? 1 : 0)
