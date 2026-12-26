// Checks the arranged Breadboard view, its picture, and the names on buttons during a run.
//   node tools/check/arranged.mjs <app.exe> <screenshot folder> <profile folder> [light|dark]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, theme] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles })
const { js, until, click, mouse } = app
let failed = 0
const check = async (name, body) => {
  try {
    const detail = await body()
    console.log(`ok    ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  } catch (e) {
    failed++
    console.log(`FAIL  ${name} — ${e.message}`)
    await app.shot(`fail-${name.replace(/\W+/g, '-')}`)
  }
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what)
}
const open = async (template) => {
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await click(`[data-testid="template-${template}"]`)
  await sleep(1000)
}
const project = () => js(`return JSON.stringify(store('project').project)`)
const press = async (x, y) => {
  await mouse('mouseMoved', x, y)
  await mouse('mousePressed', x, y, { button: 'left', clickCount: 1 })
  await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 })
  await sleep(150)
}
/** The middle of an element that `find` (page code) returns. */
const middle = (find) =>
  until(`const r = (${find})?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]`, find)

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60000)
await sleep(800)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)

await open('plant-monitor')
await click('[data-testid="view-breadboard"]')
await sleep(400)
await app.shot('arranged-1-as-in-3d')

await check('Arranged lines the view up and changes nothing in the project', async () => {
  const before = await project()
  await click('[data-testid="breadboard-arranged"]')
  await sleep(500)
  await app.shot('arranged-2-arranged')
  expect((await project()) === before, 'the project changed')
  const slanted = await js(`
    return $$('svg[aria-label="2D Breadboard wiring view"] > g > g[transform]')
      .map((g) => g.getAttribute('transform')).filter((t) => / g|translate/.test(t) && !/rotate\\(-?(0|90|180|270)\\)/.test(t))`)
  expect(slanted.length === 0, `crooked: ${slanted}`)
  const saved = await js(`return JSON.parse(localStorage.getItem('skema.layout.v2')).breadboardArranged`)
  expect(saved === true, 'the choice is not remembered')
})

await check('a wire drawn in the arranged view joins the right pins', async () => {
  const wires = await js(`return store('project').wires.length`)
  await click('[aria-label="Wire"]')
  await click('[data-testid="jumper-flat"]')
  const pin = (name) => `$$('[data-testid="pin-2d"][data-pin="${name}"]')[0]`
  await press(...(await middle(pin('D22'))))
  await press(...(await middle(pin('NC'))))
  const added = await js(`return store('project').wires.slice(${wires})`)
  expect(added.length === 1, `${added.length} wires were added`)
  const [w] = added
  expect(w.from.pinId === 'D22' && w.to.pinId === 'NC', `${w.from.pinId} to ${w.to.pinId}`)
  expect(w.style === 'bent', `it is ${w.style}, not the flat one that was picked`)
  expect(w.bends.length === 0 && !w.bends3d?.length, 'it has bends from the wrong view')
  await js(`store('project').undo()`)
  await app.shot('arranged-2b-wire-tool')
  await click('[data-testid="jumper-auto"]')
  await click('[aria-label="Select"]')
})

await check('the picture is sharp, on white, and leaves the theme alone', async () => {
  await js(`window.__picture = null
    navigator.clipboard.write = async ([item]) => {
      const bitmap = await createImageBitmap(await item.getType('image/png'))
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
      let ink = 0
      for (let i = 0; i < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] < 700) ink++
      const reader = new FileReader()
      reader.onload = () => (window.__picture = { width: bitmap.width, corner: [...data.slice(0, 4)],
        ink: ink / (data.length / 4), url: reader.result })
      reader.readAsDataURL(await item.getType('image/png'))
    }`)
  const dark = `return document.documentElement.classList.contains('dark')`
  const was = await js(dark)
  await click('[data-testid="breadboard-picture"]')
  await sleep(250)
  await click('[data-testid="picture-copy"]')
  const p = await until(`return window.__picture`, 'the picture', 15000)
  writeFileSync(join(shots, 'arranged-picture.png'), Buffer.from(p.url.split(',')[1], 'base64'))
  expect(p.width > 1500, `only ${p.width} px wide`)
  expect(p.corner.join() === '255,255,255,255', `the corner is ${p.corner}`)
  expect(p.ink > 0.05 && p.ink < 0.7, `${p.ink} of it is drawn on`)
  expect((await js(dark)) === was, 'the theme changed')
  const allowed = await js(
    `return (await navigator.permissions.query({ name: 'clipboard-write' })).state`,
  )
  expect(allowed === 'granted', `the clipboard is ${allowed}`)
  return `${p.width} px wide`
})

await open('half-adder')
await check('a button says its name in the Breadboard view during a run', async () => {
  await js(`$$('button').find((b) => b.textContent.trim() === 'Run').click()`)
  await until(`return store('simulation').isLive`, 'the run', 45000)
  await sleep(500)
  const [x, y] = await middle(`$$('[data-press]')[0]`)
  await mouse('mouseMoved', x, y)
  const text = await until(`return tid('control-tooltip')?.textContent.trim()`, 'the name', 3000)
  expect(text.startsWith('Press Button A'), text)
  await mouse('mousePressed', x, y, { button: 'left', clickCount: 1 })
  await sleep(300)
  expect(await js(`return store('simulation').pressedButtonIds.size === 1`), 'it was not pressed')
  await app.shot('arranged-3-button')
  await mouse('mouseReleased', x, y, { button: 'left', clickCount: 1 })
})

await check('Shift+click holds a button down until it is clicked again', async () => {
  const down = () => js(`return store('simulation').pressedButtonIds.size === 1`)
  const [x, y] = await middle(`$$('[data-press]')[0]`)
  const click = async (modifiers) => {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await mouse(type, x, y, { button: 'left', clickCount: 1, modifiers })
    }
    await sleep(300)
  }
  await click(8)
  expect(await down(), 'it did not stay down')
  await app.shot('arranged-4-held')
  await click(0)
  expect(!(await down()), 'it is still down')
})

console.log(failed ? `${failed} failed` : 'all ok')
if (app.errors.length) console.log('page errors:', app.errors)
app.close()
process.exit(failed ? 1 : 0)
