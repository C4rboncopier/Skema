// Takes screenshots of pages in this repository with headless Edge.
//   node docs/design/line-map/shoot.mjs <profile folder> <url path> <width> <height> <out.png|jpg> [...]
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdtempSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
const [profiles, ...jobs] = process.argv.slice(2)
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}
const server = createServer((req, res) => {
  const file = normalize(
    join(process.cwd(), decodeURIComponent(new URL(req.url, 'http://x').pathname)),
  )
  if (!file.startsWith(process.cwd()) || !existsSync(file) || !statSync(file).isFile())
    return void res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  createReadStream(file).pipe(res)
}).listen(0, '127.0.0.1')
await new Promise((r) => server.on('listening', r))
const base = `http://127.0.0.1:${server.address().port}`
const edge = spawn(
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  [
    '--headless=new',
    '--remote-debugging-port=9444',
    `--user-data-dir=${mkdtempSync(join(profiles, 'edge-'))}`,
    '--no-first-run',
    '--hide-scrollbars',
    'about:blank',
  ],
  { stdio: 'ignore' },
)
const stop = (code) => {
  edge.kill()
  process.exit(code)
}
setTimeout(() => {
  console.error('stopped after 80 s')
  stop(1)
}, 80_000).unref()
let page
while (!page) {
  await new Promise((r) => setTimeout(r, 150))
  page = (
    await fetch('http://127.0.0.1:9444/json').then(
      (r) => r.json(),
      () => [],
    )
  ).find((t) => t.type === 'page')
}
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r) => ws.addEventListener('open', r))
let id = 0
const wait = new Map()
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data)
  wait.get(m.id)?.(m)
  if (m.method === 'Runtime.exceptionThrown')
    console.log(
      'page error:',
      m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text,
    )
})
const send = (method, params = {}) =>
  new Promise((r) => {
    wait.set(++id, r)
    ws.send(JSON.stringify({ id, method, params }))
  })
await send('Runtime.enable')
await send('Page.enable')
for (let i = 0; i < jobs.length; i += 4) {
  const [url, w, h, out] = jobs.slice(i, i + 4)
  await send('Emulation.setDeviceMetricsOverride', {
    width: +w,
    height: +h,
    deviceScaleFactor: 1.5,
    mobile: false,
  })
  await send('Page.navigate', { url: base + url })
  for (let n = 0; n < 150; n++) {
    await new Promise((r) => setTimeout(r, 100))
    const v = await send('Runtime.evaluate', {
      returnByValue: true,
      awaitPromise: true,
      expression: `location.href === ${JSON.stringify(new URL(base + url).href)} && document.readyState === 'complete' && (${url.includes('scene.html')} ? !!window.ready : document.fonts.ready.then(() => true))`,
    })
    if (v.result?.result?.value === true) break
  }
  await new Promise((r) => setTimeout(r, 250))
  const at = await send('Runtime.evaluate', {
    returnByValue: true,
    expression:
      'JSON.stringify(window.at ?? [...document.querySelectorAll("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && e.clientWidth).map((e) => e.className + ":" + e.textContent.trim().slice(0, 30)).slice(0, 8))',
  })
  const jpg = out.endsWith('.jpg')
  const s = await send(
    'Page.captureScreenshot',
    jpg
      ? { format: 'jpeg', quality: 88, captureBeyondViewport: false }
      : { format: 'png', captureBeyondViewport: false },
  )
  writeFileSync(out, Buffer.from(s.result.data, 'base64'))
  console.log(out.split('/').at(-1), at.result?.result?.value)
}
server.close()
stop(0)
