// Measures how fast the simulation really runs at each speed setting, and whether Step still works after.
//   node tools/check/speeds.mjs <app.exe> <profile folder> [template id ...]
import { launch, sleep } from './app.mjs'

const [exe, profiles, ...ids] = process.argv.slice(2)
const app = await launch(exe, { profiles })
await app.until(`return !!tid('viewport-3d')`, 'the 3D view')
await sleep(1200)
await app.answerStartup()
const time = () => app.js(`return Number(store('simulation').simTimeNs) / 1e6`)

for (const id of ids) {
  await app.js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await app.click(`[data-testid="template-${id}"]`)
  await app.until(`const f = store('projectFiles'); return !f.newProjectOpen && !f.loadingStep`, id)
  await sleep(700)
  await app.click('[aria-label="Run simulation"]')
  await app.until(`return store('simulation').status === 'running'`, 'running', 30_000)
  await sleep(1500)
  for (const speed of [1, 2, 4, 1]) {
    await app.js(`store('simulation').setSpeed(${speed})`)
    await sleep(1000)
    const [t0, s0] = [Date.now(), await time()]
    await sleep(3000)
    const real = (await time()) - s0
    console.log(id, `set ${speed}x, got ${(real / (Date.now() - t0)).toFixed(2)}x`)
  }
  for (const speed of [2, 4]) {
    await app.click('[aria-label="Pause simulation"]')
    await app.js(`store('simulation').setSpeed(${speed})`)
    await app.click('[aria-label="Resume simulation"]')
    await sleep(1000)
    const [t0, s0] = [Date.now(), await time()]
    await sleep(3000)
    const got = ((await time()) - s0) / (Date.now() - t0)
    console.log(id, `set ${speed}x while paused, got ${got.toFixed(2)}x`)
  }
  await app.click('[aria-label="Pause simulation"]')
  await sleep(600)
  const before = await time()
  await app.click('[aria-label="Step simulation"]')
  await sleep(600)
  console.log(id, `step moved ${((await time()) - before).toFixed(3)} ms`)
  await app.js(`store('simulation').stop()`)
}
console.log('page errors:', JSON.stringify([...new Set(app.errors)]))
await app.close()
