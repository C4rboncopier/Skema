// The robot arm in the built app: the closed arm of the project from opening it to the disc on its new spot, the switch
// for the bubbles, and a joint put together by hand with the question that connects parts.
//   node tools/check/arm.mjs <app.exe> <screenshot folder> <profile folder> [light|dark]
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, theme] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, limit: 150 })
const { js, until, click, key } = app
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
const open = async (button) => {
  await js(`const s = store('simulation'); if (s.status !== 'idle') s.stop()`)
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await sleep(300)
  if (button === 'template-robot-arm') await app.shot('0-new-project')
  await click(`[data-testid="${button}"]`)
  await until(`const f = store('projectFiles'); return !f.newProjectOpen && !f.loadingStep`, 'the project')
  await sleep(700)
}
const part = (id) => js(`return store('project').project.parts.find((p) => p.id === '${id}')`)
const pose = (id) => js(`return store('simulation').poseByPartId['${id}']?.position ?? null`)
/** How often the board has printed `text`. */
const printed = (text) =>
  js(`return Object.values(store('simulation').serialLinesByBoardId).flat().filter((l) => String(l.text ?? '').includes('${text}')).length`)
const waitFor = async (text, times = 1) => {
  const end = Date.now() + 25_000
  while ((await printed(text)) < times) {
    if (Date.now() > end) throw new Error(`"${text}" was not printed`)
    await sleep(40)
  }
}
const near = (a, b) => a && a.every((v, i) => Math.abs(v - b[i]) < 0.0015)

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await sleep(1000)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)

await check('the robot arm opens, with nothing to fix', async () => {
  await open('template-robot-arm')
  await sleep(1500)
  await app.shot('1-open')
  const problems = await js(`return store('editor').problems.map((p) => p.message ?? p.title)`)
  expect(problems.length === 0, problems.join('; '))
})

await check('it carries the disc over and comes back to where it started', async () => {
  await click('[aria-label="Run simulation"]')
  await until(`return store('simulation').status === 'running'`, 'the run', 60_000)
  await waitFor('picked up')
  await app.shot('2-picked-up')
  await sleep(900)
  await app.shot('3-carrying')
  const speed = await js(`const s = store('simulation'); return { fps: Math.round(store('editor').fps), ratio: +s.realTimeRatio.toFixed(2) }`)
  expect(speed.fps >= 30 && speed.ratio > 0.9, `slow: ${JSON.stringify(speed)}`)
  await waitFor('put down')
  await sleep(150)
  await app.shot('4-put-down')
  const down = await pose('disc-1')
  expect(near(down, [0.1532, 0, 0.1286]), `the disc is at ${down}`)
  await waitFor('home')
  await sleep(200)
  const steps = await js(`const v = store('simulation').partVisualByPartId; return ['joint-base', 'joint-shoulder', 'joint-elbow'].map((id) => v[id].readings.steps)`)
  expect(steps.every((n) => n === 0), `steps ${steps}`)
  await app.shot('5-home')
  await waitFor('put down', 2)
  await sleep(150)
  const back = await pose('disc-1')
  expect(near(back, [0.1532, 0, -0.1286]), `the disc is back at ${back}`)
  return `${speed.fps} frames per second, speed ${speed.ratio}`
})

await check('stopped, everything stands as it was built', async () => {
  await js(`store('simulation').stop()`)
  await sleep(500)
  expect((await pose('disc-1')) === null, 'the disc stayed away')
  await app.shot('6-stopped')
})

await check('side panel, Breadboard, map and building steps show the arm', async () => {
  await js(`store('editor').selectPart('joint-shoulder'); store('editor').openPartTab('about')`)
  await sleep(500)
  await app.shot('7-panel-joint')
  await js(`store('editor').selectPart('base-1'); store('editor').openPartTab('pins')`)
  await sleep(500)
  await app.shot('7-panel-base')
  await js(`store('editor').selectPart('upper-1'); store('editor').openPartTab('about')`)
  await sleep(500)
  await app.shot('7-panel-arm')
  await js(`store('editor').selectPart(null)`)
  await click('[data-testid="view-breadboard"]')
  await sleep(900)
  await app.shot('8-breadboard')
  await click('[data-testid="breadboard-arranged"]')
  await sleep(900)
  await app.shot('8-breadboard-arranged')
  await click('[data-testid="breadboard-arranged"]').catch(() => {})
  await click('[data-testid="view-3d"]')
  await sleep(400)
})

await check('the bubbles can be hidden, with the button and with B', async () => {
  const bubbles = () => js(`return document.querySelectorAll('[data-testid="pin-badge"]').length`)
  /** The most bubbles seen in two seconds of the running arm. */
  const most = async () => {
    let n = 0
    for (let i = 0; i < 20; i++) {
      n = Math.max(n, await bubbles())
      await sleep(100)
    }
    return n
  }
  await click('[aria-label="Run simulation"]')
  await until(`return store('simulation').status === 'running'`, 'the run', 60_000)
  await waitFor('picked up')
  const shown = await most()
  expect(shown > 0, 'there were no bubbles to hide')
  await app.shot('11-bubbles')
  await click('[data-testid="toggle-bubbles"]')
  await sleep(150)
  expect((await most()) === 0, 'bubbles are still there')
  await app.shot('11-no-bubbles')
  await key('b')
  await sleep(150)
  expect((await most()) > 0, 'B did not bring them back')
  await js(`store('simulation').stop()`)
  return `${shown} at once`
})

const flat = (x, z) => ({ position: [x, 0, z], rotation: [0, 0, 0, 1], scale: 1 })
await check('a joint is put together with Connect, and stands on the table', async () => {
  await open('new-project-blank')
  for (const [id, partId, x] of [['Gearbox', 'gearbox_nema17_4to1', 0], ['Motor', 'stepper_nema17', 0.3], ['Arm', 'arm_fore_120', -0.3]]) {
    await run('add_part', { id, partId, name: id, transform: flat(x, 0) })
  }
  await sleep(1200)
  await run('move_part', { id: 'Motor', transform: flat(0.08, 0.02) })
  await js(`store('connect').putDown('Motor')`)
  await sleep(400)
  await js(`store('editor').selectPart('Gearbox')`)
  await key('f')
  await sleep(700)
  await app.shot('9-motor-asks')
  const text = await js(`return tid('connect-card')?.innerText.replace(/\\s+/g, ' ') ?? null`)
  expect(text?.startsWith('Connect Motor to Gearbox?'), `asked ${text}`)
  await click('[data-testid="connect-yes"]')
  await sleep(400)
  const [motor, gearbox] = [await part('Motor'), await part('Gearbox')]
  expect(motor.mount?.hostId === 'Gearbox' && Math.abs(motor.transform.position[1]) < 1e-6, JSON.stringify(motor))
  expect(Math.abs(gearbox.transform.position[1] - 0.04) < 1e-6, `gearbox at ${gearbox.transform.position}`)
  await run('mount_part', { id: 'Arm', hostId: 'Gearbox' })
  await sleep(400)
  await key('f')
  await sleep(700)
  await app.shot('10-joint')
  await js(`store('project').undo(); store('project').undo()`)
  expect(!(await part('Motor')).mount && (await part('Gearbox')).transform.position[1] === 0, 'undo left something')
  return text
})

await check('a closed arm base gets all its wires from one question', async () => {
  await open('new-project-blank')
  for (const [id, partId, x] of [['Arm', 'arm_closed_base', 0], ['Shield', 'shield_cnc_v3', 0.4]]) {
    await run('add_part', { id, partId, name: id, transform: flat(x, 0) })
  }
  await sleep(1200)
  await run('move_part', { id: 'Shield', transform: flat(-0.15, 0) })
  await js(`store('connect').putDown('Shield')`)
  await sleep(700)
  await app.shot('12-base-asks')
  const text = await js(`return tid('connect-card')?.innerText.replace(/\\s+/g, ' ') ?? null`)
  expect(text?.includes('3 plugs'), `asked ${text}`)
  await click('[data-testid="connect-yes"]')
  await sleep(700)
  await app.shot('12-base-wired')
  const wires = await js(`return store('project').project.wires.length`)
  expect(wires === 12, `${wires} wires`)
  return text
})

console.log(failed ? `${failed} failed` : 'all ok')
if (app.errors.length) console.log('page errors:', app.errors)
app.close()
process.exit(failed ? 1 : 0)
