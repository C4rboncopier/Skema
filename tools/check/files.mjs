// Opens a copy of an example project, draws a wire in the 2D view, saves with Ctrl+S and reopens it.
//   node tools/check/files.mjs <app.exe> <profile folder>
import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from './app.mjs'

const [exe, profiles] = process.argv.slice(2)
const file = join(profiles, 'wire-test.skema')
copyFileSync('examples/marketplace/traffic-light.skema', file)
const open = async () => {
  const app = await launch(exe, { profiles, args: [file], limit: 40 })
  await app.until(`return store('project')?.parts.length > 0`, 'the project')
  await sleep(1200)
  await app.answerStartup()
  return app
}
const wires = `return store('project').wires.length`

let app = await open()
const gl = `const g = document.createElement('canvas').getContext('webgl2'); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)`
console.log('graphics:', await app.js(gl))
const before = await app.js(wires)
await app.click('[data-testid="view-breadboard"]')
await sleep(800)
await app.click('[aria-label="Wire"]')
for (const pin of ['A4', 'A5']) {
  const [x, y] = await app.until(
    `const t = $$('svg g > circle + text').find((t) => t.textContent.trim() === '${pin}')
     const r = t?.previousElementSibling.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]`,
    `pin ${pin}`,
  )
  await app.mouse('mouseMoved', x, y, { button: 'none' })
  await app.mouse('mousePressed', x, y)
  await app.mouse('mouseReleased', x, y)
  await sleep(300)
}
const made = (await app.js(wires)) - before
console.log(made === 1 ? 'ok   ' : 'FAIL ', `wire drawn in 2D (${before} -> ${before + made})`)
await app.js(`document.activeElement?.blur()`)
await app.key('s', { ctrl: true })
await sleep(1200)
const saved = JSON.stringify(JSON.parse(readFileSync(file, 'utf8')))
const status = await app.js(`return store('projectFiles').saveStatus + ', dirty ' + store('project').isDirty`)
console.log('      saved:', status, `${saved.length} bytes`)
await app.close()

app = await open()
const after = await app.js(wires)
console.log(after === before + made && made ? 'ok   ' : 'FAIL ', `saved wire is there after reopening (${after})`)
console.log('page errors:', JSON.stringify(app.errors))
await app.close()
