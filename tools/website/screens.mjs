// Pictures of the built app for the website: its views in light and dark, and the example projects.
//   node tools/website/screens.mjs <app.exe> <profile folder> views
//   node tools/website/screens.mjs <app.exe> <profile folder> projects [template id,...]
// Windows only (see tools/check/app.mjs). Close Skema first: it allows one window at a time.
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { launch, sleep } from '../check/app.mjs'

const [exe, profiles, what, only] = process.argv.slice(2)
const site = fileURLToPath(new URL('../../apps/website/', import.meta.url))
const out = `${site}public/${what}/`
mkdirSync(out, { recursive: true })
const app = await launch(exe, { profiles, limit: 420 })
const { js, until, click, send } = app
const [width, height] = what === 'views' ? [1440, 900] : [1280, 800]

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1.5, mobile: false })
await sleep(800)
await app.answerStartup()

/** Where the parts of the window are, as a share of it. */
const PLACES = `
  const box = (e) => {
    if (!e || !e.getClientRects().length) return null
    const r = e.getBoundingClientRect()
    return [r.x / innerWidth, r.y / innerHeight, r.width / innerWidth, r.height / innerHeight].map((v) => +v.toFixed(4))
  }
  return {
    top: box($('header')),
    side: box($('aside[aria-label="Side panel"]')),
    strip: box($('[data-testid^="strip-"]')?.closest('section')),
    dock: box($('[aria-label="Run simulation"], [aria-label="Pause simulation"]')?.parentElement),
  }`

const parts = {}
/** Where the project stands in its picture: its middle and the width around it, as parts of the picture's width. */
const CLOSE = {
  'fire-alarm': [0.54, 0.32, 0.6],
  greenhouse: [0.57, 0.27, 0.77],
  'lcd-keypad-menu': [0.5, 0.3, 0.47],
  'motor-shield-car': [0.5, 0.32, 0.73],
  'parking-sensor': [0.456, 0.28, 0.77],
  'robot-arm': [0.524, 0.336, 0.55],
  'sense-hat-weather': [0.498, 0.304, 0.48],
  'smart-room': [0.492, 0.26, 0.77],
}
const cut = (name) => {
  if (!CLOSE[name]) return null
  const [w, h] = [width * 1.5, height * 1.5]
  const [x, y, part] = CLOSE[name]
  const [cw, ch] = [Math.round(w * part), Math.round(h * part)]
  const inside = (v, most) => Math.round(Math.min(most, Math.max(0, v)))
  return { left: inside(x * w - cw / 2, w - cw), top: inside(y * w - ch / 2, h - ch), width: cw, height: ch }
}
/** One picture in each theme. */
async function picture(name) {
  await js(`document.activeElement?.blur(); store('project').markSaved(); store('editor').cameraHintDismissed = true`)
  await app.mouse('mouseMoved', 2, 2, { button: 'none' })
  for (const theme of ['dark', 'light']) {
    await js(`store('theme').setSetting('${theme}')`)
    await sleep(650)
    const { result } = await send('Page.captureScreenshot', { format: 'png' })
    const image = sharp(Buffer.from(result.data, 'base64'))
    const close = what === 'projects' && cut(name)
    if (close) image.extract(close).resize(1280, 800, { withoutEnlargement: true })
    await image.webp({ quality: 84 }).toFile(`${out}${name}-${theme}.webp`)
  }
  parts[name] = await js(PLACES)
  console.log(name, JSON.stringify(parts[name]), Date.now() - app.started)
}
async function open(id) {
  await js(`const s = store('simulation'); if (s.status !== 'idle') s.stop()`)
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await sleep(250)
  await click(`[data-testid="template-${id}"]`)
  await until(`const f = store('projectFiles'); return !f.newProjectOpen && !f.loadingStep`, id)
  await sleep(700)
}
async function run() {
  await click('[aria-label="Run simulation"]')
  await until(`return store('simulation').status === 'running'`, 'the run', 150_000)
}
const said = (text) =>
  until(
    `return Object.values(store('simulation').serialLinesByBoardId).flat().some((l) => String(l.text ?? '').includes('${text}'))`,
    text,
    25_000,
  )
const pause = () => js(`store('simulation').pause()`)
const stop = () => js(`store('simulation').stop()`)

async function views() {
  await open('robot-arm')
  await run()
  await click('[data-testid="strip-map"]')
  await said('picked up')
  await sleep(1300)
  await pause()
  await picture('scene')
  await js(`const p = store('project').project.parts.find((x) => x.partId === 'uno')
    store('editor').selectPart(p.id); store('editor').openPartTab('code')`)
  await sleep(1500)
  await picture('code')
  await stop()
  await js(`store('editor').clearPartSelection(); store('editor').openSide('selection')`)
  await click('[data-testid="open-build-guide"]')
  await sleep(600)
  await picture('build')
  await js(`store('buildGuide').open = false`)

  await open('smart-room')
  await run()
  await said('lamp ON')
  // The light changes for a while, so that the chart has something to show.
  await js(`store('editor').openSide('room')`)
  await sleep(500)
  for (const lux of [40, 90, 200, 420, 700, 420, 160, 60, 30, 20]) {
    await js(`const e = $('[aria-label="Light slider"]'); e.value = '${lux}'; e.dispatchEvent(new Event('input', { bubbles: true }))`)
    await sleep(2600)
  }
  await js(`store('editor').openSide('selection')`)
  await click('[data-testid="view-dashboard"]')
  await sleep(900)
  await picture('dashboard')
  await click('[data-testid="view-3d"]')
  await click('[data-testid="strip-timeline"]')
  await js(`store('editor').openSide('network')`)
  await sleep(900)
  await picture('network')
  await stop()
  await js(`store('editor').openSide('selection')`)
  await click('[data-testid="strip-map"]')
  await click('[data-testid="view-breadboard"]')
  await sleep(700)
  await click('[data-testid="breadboard-arranged"]')
  await sleep(900)
  await picture('breadboard')
  await click('[data-testid="view-3d"]')
  await js(`store('editor').openParts()`)
  await sleep(900)
  await picture('library')
  await js(`store('editor').closeParts(); store('editor').openSide('room')`)
  await sleep(600)
  await picture('room')
  writeFileSync(`${site}src/data/views.json`, `${JSON.stringify({ width, height, parts }, null, 2)}\n`)
}

/** Everything but the scene goes out of sight: the page has its own words and buttons. */
const ONLY_SCENE = `
  if (!$('#only-scene')) {
    const s = document.createElement('style')
    s.id = 'only-scene'
    s.textContent = '[data-aside] { visibility: hidden !important }'
    document.head.append(s)
  }
  const canvas = tid('viewport-3d').querySelector('canvas') ?? tid('viewport-3d')
  for (const e of $$('#app *')) if (!e.contains(canvas) && !canvas.contains(e)) e.setAttribute('data-aside', '')`

async function projects() {
  const ids = only?.split(',') ?? [
    'robot-arm',
    'smart-room',
    'greenhouse',
    'fire-alarm',
    'motor-shield-car',
    'parking-sensor',
    'lcd-keypad-menu',
    'sense-hat-weather',
  ]
  const waitFor = { 'robot-arm': 'picked up', 'smart-room': 'lamp ON' }
  await js(`store('editor').sideCollapsed = true; store('editor').stripCollapsed = true`)
  for (const id of ids) {
    try {
      await open(id)
      await run()
      if (waitFor[id]) await said(waitFor[id])
      await sleep(2600)
      await pause()
      await js(ONLY_SCENE)
      await picture(id)
    } catch (e) {
      console.log(id, 'FAILED', e.message)
    }
    await js(`$$('[data-aside]').forEach((e) => e.removeAttribute('data-aside'))`)
  }
}

if (what === 'views') await views()
else await projects()
console.log('errors', app.errors.slice(0, 5))
await js(`store('project').markSaved()`)
await app.close()
