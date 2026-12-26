// Opens the built web page in Edge at several sizes, dark and light, and takes pictures of every station.
// Windows only. Build first: npm run build:local -w @skema/website
//   node tools/check/website.mjs <folder for pictures> [views, such as 1440-dark,hands]
//   node tools/check/website.mjs <folder> stills    writes the pictures of the arm and the room for pages without 3D
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { preview } from 'vite'

const [out, only] = process.argv.slice(2)
if (!out) throw new Error('Give a folder for the pictures.')
mkdirSync(out, { recursive: true })
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
// Not the port of `npm run preview`, which may be open in a browser.
const PORT = 4390
const PAGE = `http://127.0.0.1:${PORT}/`
const READING = readFileSync(new URL('./reading.js', import.meta.url), 'utf8')
const RELEASE = JSON.parse(readFileSync(new URL('../../apps/website/src/data/release.json', import.meta.url), 'utf8'))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Uses the page with the mouse and the keyboard. */
async function hands({ run, send, expect, picture }) {
  const show = async (selector) => {
    await run(`document.querySelector('${selector}').scrollIntoView({ block: 'center', behavior: 'instant' })`)
    await sleep(500)
    return run(`(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } })()`)
  }
  const mouse = (type, { x, y }) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 })
  const click = async (at) => {
    await mouse('mousePressed', at)
    await mouse('mouseReleased', at)
    await sleep(300)
  }
  const press = async (key, code, text) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, text })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code })
    await sleep(300)
  }
  const reads = (name) => run(`document.querySelector('[data-say="${name}"] dd').textContent`)

  const room = await show('[data-room] canvas')
  // The house has risen and everything is in its place.
  await sleep(4500)
  await click({ x: room.x + 40, y: room.y + 230 })
  await sleep(400)
  expect(await reads('motion'), 'Someone moves')
  expect(await reads('lamp'), 'On')
  await picture('1-lamp')
  await click(await show('[name="lamp"][value="off"]'))
  expect(await reads('lamp'), 'Off')
  await click(await show('[name="lamp"][value="on"]'))
  expect(await reads('lamp'), 'On')
  await run(`document.querySelector('.daylight').focus()`)
  await press('End', 35)
  await picture('2-day')
  await click(await show('[name="lamp"][value="auto"]'))
  expect(await reads('lamp'), 'Off')
  await run(`document.querySelector('.daylight').focus()`)
  await press('Home', 36)
  await run(`document.querySelector('[data-room] canvas').focus()`)
  await press('ArrowLeft', 37)
  expect(await reads('lamp'), 'On')
  await sleep(7500)
  expect(await reads('lamp'), 'Off')

  await show('[data-map] svg')
  const says = () => run(`document.querySelector('.map-says').textContent`)
  expect((await says()).startsWith('Every line'), true)
  await click(await show('[data-cut="1"] .handle'))
  expect((await says()).startsWith('The shoulder joint stands still'), true)
  await picture('3-cut')
  // Dots go over the lines that work, never over the one that is cut.
  const dots = await run(`new Promise((done) => {
    const seen = { cut: 0, other: 0 }
    const look = setInterval(() => {
      seen.cut += document.querySelectorAll('.cut .pulse').length
      seen.other += document.querySelectorAll('[data-cut]:not(.cut) .pulse').length
    }, 30)
    setTimeout(() => (clearInterval(look), done(seen)), 1500)
  })`)
  expect(dots.cut, 0)
  expect(dots.other > 0, true)
  await run(`document.querySelector('[data-cut="3"]').focus()`)
  await press('Enter', 13, '\r')
  expect((await says()).startsWith('The shield is off'), true)
  await picture('4-cut')
  await press(' ', 32, ' ')
  expect((await says()).startsWith('Every line'), true)

  await show('.window')
  await click(await show('[data-view="code"]'))
  await sleep(900)
  // One picture, flat.
  expect(await run(`[...document.querySelectorAll('.window img')].map((i) => new URL(i.src).pathname + getComputedStyle(i).transform + getComputedStyle(i.parentElement).transform).join()`), '/views/code-light.webpnonenone')
  await press('ArrowRight', 39)
  expect(await run(`document.querySelector('[aria-selected="true"]').dataset.view`), 'breadboard')
  await picture('5-inside')

  // The parts move by themselves, however the page is scrolled, and stop for a hand.
  const belt = () => run(`new DOMMatrix(getComputedStyle(document.querySelector('.shelf ul')).transform).m41`)
  const shelf = await show('.shelf')
  await mouse('mouseMoved', { x: 5, y: 5 })
  await sleep(900)
  const first = await belt()
  await sleep(1000)
  const second = await belt()
  expect(first - second > 20 && first - second < 80, true)
  await run(`scrollBy({ top: 150, behavior: 'instant' })`)
  await sleep(60)
  expect(Math.abs((await belt()) - second) < 25, true)
  await run(`scrollBy({ top: -150, behavior: 'instant' })`)
  await mouse('mousePressed', shelf)
  const held = await belt()
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', { x: shelf.x - i * 50, y: shelf.y })
  await sleep(200)
  expect(Math.round((await belt()) - held), -300)
  await mouse('mouseReleased', { x: shelf.x - 300, y: shelf.y })
  // Once around the belt: where a model stands, no picture of the same part is left under it.
  for (let round = 0; round < 5; round++) {
    await mouse('mousePressed', { x: 1400, y: shelf.y })
    for (let i = 1; i <= 8; i++) await mouse('mouseMoved', { x: 1400 - i * 160, y: shelf.y })
    await mouse('mouseReleased', { x: 120, y: shelf.y })
    await sleep(350)
    expect(await run(`[...document.querySelectorAll('.shelf li')].filter((li) => { const b = li.getBoundingClientRect(); return b.right > 0 && b.left < innerWidth && getComputedStyle(li.querySelector('img')).opacity !== '0' }).map((li) => li.dataset.part).join()`), '')
  }
  await picture('6-round')
  await click(await show('.hold'))
  await mouse('mouseMoved', { x: 5, y: 5 })
  await sleep(2500)
  const rest = await belt()
  await sleep(500)
  expect(Math.abs((await belt()) - rest) < 1, true)
  await picture('6-parts')

  const name = () => run(`document.querySelector('.deck .front b').textContent`)
  expect(await name(), 'Robot arm')
  await click(await show('[data-turn="1"]'))
  await sleep(900)
  expect(await name(), 'Smart room')
  const deck = await show('.deck')
  await mouse('mousePressed', deck)
  for (let i = 1; i <= 6; i++) await mouse('mouseMoved', { x: deck.x + i * 40, y: deck.y })
  await mouse('mouseReleased', { x: deck.x + 240, y: deck.y })
  await sleep(900)
  expect(await name(), 'Robot arm')
  await picture('7-projects')

  await click(await show('.theme'))
  await sleep(900)
  expect(await run(`document.documentElement.classList.contains('dark')`), true)

  await send('Browser.setDownloadBehavior', { behavior: 'deny' })
  const file = await run(`fetch(document.querySelector('[data-download]').href, { method: 'HEAD' }).then((r) => Number(r.headers.get('content-length')))`)
  expect(file, RELEASE.bytes)
  await click(await show('[data-download]'))
  expect(await run(`document.querySelector('.after').hidden`), false)
  expect(await run(`document.querySelector('.after').textContent.includes('${RELEASE.sha256}')`), true)
  await sleep(700)
  await picture('8-after')
  const text = await run(`fetch('/credits.txt').then((r) => r.text())`)
  expect(text.includes('GNU GENERAL PUBLIC LICENSE') && text.includes('three.js authors'), true)
}

/** Less motion: nothing is tied to scrolling and everything is there from the start. */
async function calm({ run, expect, picture }) {
  await sleep(2500)
  expect(await run(`[...document.querySelectorAll('.line .red')].every((p) => p.style.strokeDashoffset === '0')`), true)
  expect(await run(`document.querySelector('.run').offsetHeight < innerHeight * 1.4`), true)
  expect(await run(`[...document.querySelectorAll('.list li')].every((l) => l.classList.contains('got'))`), true)
  await picture('start')
  await run(`document.querySelector('#code').scrollIntoView()`)
  await sleep(500)
  await picture('code')
}

/** The manual: its list follows the reader, and searching leaves the chapters with every word. */
async function manual({ view, run, send, expect, picture }) {
  await sleep(700)
  await picture('start')
  await run(`document.getElementById('run').scrollIntoView({ behavior: 'instant' })`)
  await sleep(900)
  expect(await run(`document.querySelector('.nav-list [aria-current]').textContent`), 'Running a project')
  await picture('chapter')
  if (view.touch) await run(`document.querySelector('.nav-box').open = true`)
  await run(`document.querySelector('.search input').focus()`)
  await send('Input.insertText', { text: 'outage broker' })
  await sleep(500)
  expect(await run(`[...document.querySelectorAll('[data-chapter]:not([hidden])')].map((c) => c.id).join()`), 'network')
  await picture('search')
  await run(`(() => { const i = document.querySelector('.search input'); i.value = ''; i.dispatchEvent(new Event('input')) })()`)
  const missing = await run(`(async () => {
    const pages = [...document.querySelectorAll('.nav-list a')].filter((a) => !document.querySelector(a.hash)).map((a) => a.hash)
    const images = [...new Set([...document.images].map((i) => i.src))]
    const found = await Promise.all(images.map((src) => fetch(src, { method: 'HEAD' }).then((r) => (r.headers.get('content-type')?.startsWith('image') ? '' : src))))
    return [...pages, ...found].filter(Boolean).join()
  })()`)
  expect(missing, '')
}

async function noModel({ run, expect, picture }) {
  await sleep(2500)
  expect(await run(`document.querySelector('.still img').getBoundingClientRect().width > 300`), true)
  await picture('start')
}

async function noScript({ run, expect, picture }) {
  await sleep(1200)
  expect(await run(`document.querySelector('.still img').getBoundingClientRect().width > 300`), true)
  expect(await run(`getComputedStyle(document.querySelector('.theme')).display`), 'none')
  await picture('start')
  for (const id of ['code', 'room', 'inside', 'projects', 'download']) {
    await run(`document.getElementById('${id}').scrollIntoView({ behavior: 'instant' })`)
    await sleep(400)
    await picture(id)
  }
}

async function stills({ run, send }) {
  await sleep(4000)
  const save = async (selector, name) => {
    const clip = await run(`(() => { const b = document.querySelector('${selector}').getBoundingClientRect(); return { x: b.x + scrollX, y: b.y + scrollY, width: b.width, height: b.height, scale: 1.5 } })()`)
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true })
    await sharp(Buffer.from(data, 'base64')).webp({ quality: 82 }).toFile(fileURLToPath(new URL(`../../apps/website/public/${name}.webp`, import.meta.url)))
  }
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await run(`document.querySelector('.theme').click()`)
    await sleep(1500)
    await run(`document.querySelectorAll('.top, .line, .hero, .ground, .tags').forEach((e) => (e.style.visibility = 'hidden')); document.documentElement.style.background = 'none'`)
    await sleep(300)
    await save('.stage canvas', `arm-${theme}`)
    await run(`document.querySelector('#room').scrollIntoView({ behavior: 'instant' })`)
    await sleep(6500)
    await save('[data-room] canvas', `room-${theme}`)
    await run(`document.querySelectorAll('.top, .line, .hero, .ground, .tags').forEach((e) => (e.style.visibility = ''))`)
    await run(`scrollTo({ top: 0, behavior: 'instant' })`)
  }
}

const VIEWS = [
  { name: '1440-dark', w: 1440, h: 900, dark: true },
  { name: '1440-light', w: 1440, h: 900 },
  { name: '1920-dark', w: 1920, h: 1080, dark: true },
  { name: '768-light', w: 768, h: 1024 },
  { name: '375-dark', w: 375, h: 812, dark: true, touch: true },
  { name: '375-light', w: 375, h: 812, touch: true },
  { name: 'manual-dark', w: 1440, h: 900, dark: true, path: 'manual/', use: manual },
  { name: 'manual-phone', w: 375, h: 812, touch: true, path: 'manual/', use: manual },
  { name: 'hands', w: 1440, h: 900, use: hands },
  { name: 'calm', w: 1440, h: 900, dark: true, calm: true, use: calm },
  { name: 'no-3d', w: 1440, h: 900, before: 'HTMLCanvasElement.prototype.getContext = () => null', use: noModel },
  { name: 'no-script', w: 1440, h: 900, dark: true, noScript: true, use: noScript },
  { name: 'stills', w: 1440, h: 900, use: stills },
].filter((v) => (only ? only.split(',').includes(v.name) : v.name !== 'stills'))

const server = await preview({
  root: fileURLToPath(new URL('../../apps/website', import.meta.url)),
  preview: { port: PORT },
})
// Pages of one browser take turns drawing, so the pictures are taken in several browsers at once.
const PORTS = [9377, 9378, 9379].slice(0, VIEWS.length)
const edges = PORTS.map((port) => spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${mkdtempSync(join(out, 'profile-'))}`,
  '--no-first-run',
  '--hide-scrollbars',
  '--force-color-profile=srgb',
  'about:blank',
]))

async function connect(url) {
  const ws = new WebSocket(url)
  await new Promise((r, no) => ((ws.onopen = r), (ws.onerror = no)))
  let id = 0
  const waiting = new Map()
  const events = []
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    if (!m.id) return events.push(m)
    const { yes, no } = waiting.get(m.id)
    waiting.delete(m.id)
    if (m.error) no(new Error(m.error.message))
    else yes(m.result)
  }
  const send = (method, params = {}) =>
    new Promise((yes, no) => {
      waiting.set(++id, { yes, no })
      ws.send(JSON.stringify({ id, method, params }))
    })
  return { send, events }
}

async function look(view, port) {
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json()
  const { send, events } = await connect(tab.webSocketDebuggerUrl)
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'page error')
    return r.result.value
  }
  const picture = async (name) => {
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(out, `${view.name}-${name}.png`), Buffer.from(data, 'base64'))
  }
  for (const domain of ['Page', 'Runtime', 'Network', 'Log']) await send(`${domain}.enable`)
  await send('Emulation.setDeviceMetricsOverride', {
    width: view.w,
    height: view.h,
    deviceScaleFactor: view.touch ? 2 : 1,
    mobile: Boolean(view.touch),
  })
  if (view.touch) await send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: view.dark ? 'dark' : 'light' },
      { name: 'prefers-reduced-motion', value: view.calm ? 'reduce' : 'no-preference' },
    ],
  })
  if (view.before) await send('Page.addScriptToEvaluateOnNewDocument', { source: view.before })
  if (view.noScript) await send('Emulation.setScriptExecutionDisabled', { value: true })
  await send('Page.navigate', { url: PAGE + (view.path ?? '') })
  const wrong = []
  const report = async () => {
    const errors = events
      .filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error'))
      .map((e) => e.params.exceptionDetails?.exception?.description ?? e.params.entry?.text)
    const elsewhere = events
      .filter((e) => e.method === 'Network.requestWillBeSent')
      .map((e) => e.params.request.url)
      .filter((u) => !u.startsWith(PAGE) && !/^(data|blob|about):/.test(u))
    const wide = await run('document.documentElement.scrollWidth - innerWidth')
    // It measures colours with a canvas, which the view without 3D has taken away.
    if (!view.before && view.name !== 'stills') wrong.push(...(await run(READING)))
    const bad = [...wrong, ...errors, ...elsewhere, ...(wide > 0 ? [`${wide} px too wide`] : [])]
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${view.name} ${bad.join('; ')}`)
    return { view, run, send, bad: bad.length }
  }
  if (view.use) {
    const expect = (got, want) => got === want || wrong.push(`${new Error().stack.split('\n')[2].match(/:(\d+):\d+/)[1]}: ${got}, not ${want}`)
    if (!view.noScript) await sleep(1500)
    await view.use({ view, run, send, expect, picture })
    return report()
  }
  await sleep(700)
  await picture('0-early')
  await sleep(2600)
  await picture('0-start')
  const go = async (y, name) => {
    await run(`scrollTo({ top: ${y}, behavior: 'instant' })`)
    await sleep(850)
    await picture(name)
  }
  const at = (id) => run(`document.getElementById('${id}').getBoundingClientRect().top + scrollY`)
  const code = await at('code')
  const room = await at('room')
  await go(code - view.h * 0.3, '1-code')
  for (const part of [0.25, 0.45, 0.62, 0.95]) {
    await go(code + (room - code - view.h) * part, `1-code-${part * 100}`)
  }
  for (const [i, id] of ['room', 'signals', 'inside', 'build', 'parts', 'projects', 'download'].entries()) {
    await go((await at(id)) + view.h * 0.1, `${i + 2}-${id}`)
  }
  await go(1e6, '10-end')
  return report()
}

/** Frames while the whole page goes by. One page at a time, so that they do not slow each other down. */
async function measure({ view, run, send }) {
  await send('Page.bringToFront')
  const speed = await run(`new Promise((done) => {
    scrollTo({ top: 0, behavior: 'instant' })
    const end = document.documentElement.scrollHeight - innerHeight
    const times = []
    let first
    const step = (t) => {
      first ??= t
      times.push(t)
      const part = (t - first) / 4000
      scrollTo({ top: end * part, behavior: 'instant' })
      if (part < 1) return requestAnimationFrame(step)
      const gaps = times.slice(1).map((x, i) => x - times[i]).sort((a, b) => a - b)
      done({ fps: Math.round((1000 * gaps.length) / (times.at(-1) - times[0])), slow: Math.round(gaps[Math.floor(gaps.length * 0.99)]) })
    }
    requestAnimationFrame(step)
  })`)
  console.log(`     ${view.name}: ${speed.fps} frames per second, slowest 1% ${speed.slow} ms`)
  return speed.fps < 60 ? 1 : 0
}

let failed = 0
try {
  const opened = await Promise.all(
    PORTS.map(async (port, n) => {
      for (let i = 0; ; i++) {
        try {
          await fetch(`http://127.0.0.1:${port}/json/version`)
          break
        } catch (error) {
          if (i > 120) throw error
          await sleep(250)
        }
      }
      const pages = []
      for (const [i, view] of VIEWS.entries()) if (i % PORTS.length === n) pages.push(await look(view, port))
      return pages
    }),
  )
  const pages = opened.flat()
  for (const page of pages) failed += page.bad
  // The largest and the smallest page are enough for the speed.
  for (const page of pages) if (/^(1920|375)-dark|^1440-light/.test(page.view.name)) failed += await measure(page)
} finally {
  for (const edge of edges) edge.kill()
  await server.close()
}
process.exit(failed ? 1 : 0)
