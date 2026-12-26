// Installs the optional compilers with the app's own Install buttons (Settings, Compilers).
//   node tools/check/addons.mjs <app.exe> <screenshot folder> <profile folder>
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, limit: 900 })
await app.until(`return !!tid('viewport-3d')`, 'the 3D view')
await sleep(1200)
await app.answerStartup()
await app.js(`store('editor').setSettingsOpen(true)`)
await app.click('[data-testid="settings-tab-compilers"]')
await sleep(1500)
const install = `$$('button').filter((b) => b.textContent.trim() === 'Install' && b.getClientRects().length)`
// Last one first: the ESP32 compiler is the smaller download.
for (let left = await app.js(`return ${install}.length`); left > 0; left--) {
  const t0 = Date.now()
  await app.js(`${install}.at(-1).click()`)
  await sleep(1000)
  await app.until(`return !store('compiler').activeCoreActionId`, 'the install', 420_000)
  await sleep(1500)
  const now = await app.js(`return ${install}.length`)
  console.log(now < left ? 'ok   ' : 'FAIL ', `install took ${Math.round((Date.now() - t0) / 1000)} s, ${now} still to install`)
  await app.shot(`addons-${left}`)
}
console.log(await app.js(`return $$('[role="dialog"]').map((d) => d.innerText).join(' | ').replace(/\\s+/g, ' ')`))
console.log('page errors:', JSON.stringify(app.errors))
await app.close()
