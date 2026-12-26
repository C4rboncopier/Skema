// Starts the built desktop app and drives it over the WebView2 DevTools port. Used by walkthrough.mjs.
// Windows only. The app runs with its own webview profile, so first-run screens appear every time.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Values every evaluated snippet can use. */
const PRELUDE = `
  const pinia = document.querySelector('#app').__vue_app__.config.globalProperties.$pinia
  const store = (id) => pinia._s.get(id)
  const $ = (s) => document.querySelector(s)
  const $$ = (s) => [...document.querySelectorAll(s)]
  const label = (l) => $('[aria-label="' + l + '"]')
  const tid = (t) => $('[data-testid="' + t + '"]')
`

/** `profiles`: folder for the throwaway webview profiles. They are left there; nothing is deleted. */
export async function launch(exe, { port = 9333, args = [], shots, profiles = tmpdir(), limit = 90 } = {}) {
  mkdirSync(profiles, { recursive: true })
  const profile = mkdtempSync(join(profiles, 'app-walk-'))
  if (shots) mkdirSync(shots, { recursive: true })
  const started = Date.now()
  const child = spawn(exe, args, {
    env: {
      ...process.env,
      SKEMA_E2E: '1',
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port} --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling`,
    },
    stdio: 'ignore',
  })
  // The app allows one window at a time, so a script that hangs must not leave it open.
  const guard = setTimeout(() => {
    console.error(`stopped after ${limit} s`)
    child.kill()
    process.exit(1)
  }, limit * 1000)
  guard.unref()
  let exited = null
  child.on('exit', (code) => (exited = code ?? -1))

  let page
  while (!page) {
    if (exited !== null) throw new Error(`the app closed with code ${exited}`)
    if (Date.now() - started > 20_000) {
      child.kill()
      throw new Error('no DevTools page after 20 s; is another copy of the app open?')
    }
    await sleep(100)
    const list = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => [])
    page = list.find((t) => t.type === 'page' && /tauri\.localhost|localhost:1420/.test(t.url))
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((ok, no) => {
    ws.addEventListener('open', ok, { once: true })
    ws.addEventListener('error', no, { once: true })
  })
  let id = 0
  const waiting = new Map()
  const errors = []
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data))
    if (m.id) {
      waiting.get(m.id)?.(m)
      waiting.delete(m.id)
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails
      errors.push(d.exception?.description?.split('\n')[0] ?? d.text)
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300))
    }
  })
  const send = (method, params = {}) =>
    new Promise((ok) => {
      waiting.set(++id, ok)
      ws.send(JSON.stringify({ id, method, params }))
    })
  await send('Runtime.enable')

  const js = async (body) => {
    const r = await send('Runtime.evaluate', {
      expression: `(async () => { ${PRELUDE}; ${body} })()`,
      awaitPromise: true,
      returnByValue: true,
    })
    const bad = r.result?.exceptionDetails
    if (bad) throw new Error(bad.exception?.description?.split('\n')[0] ?? bad.text)
    return r.result?.result?.value
  }
  const until = async (body, what, ms = 20_000) => {
    const end = Date.now() + ms
    for (;;) {
      const v = await js(body).catch(() => undefined)
      if (v) return v
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}`)
      await sleep(150)
    }
  }
  const mouse = (type, x, y, extra = {}) =>
    send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1, ...extra })
  /** A real mouse click in the middle of the first visible match; fails if something covers it. */
  const click = async (selector, { count = 1, button = 'left' } = {}) => {
    const q = JSON.stringify(selector)
    const p = await until(
      `const e = $$(${q}).find((e) => e.getClientRects().length); if (!e) return null
       e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect()
       return { x: r.x + r.width / 2, y: r.y + r.height / 2, off: !!e.disabled }`,
      selector,
    )
    if (p.off) throw new Error(`${selector} is disabled`)
    await mouse('mouseMoved', p.x, p.y, { button: 'none' })
    for (let n = 1; n <= count; n++) {
      await mouse('mousePressed', p.x, p.y, { clickCount: n, button })
      await mouse('mouseReleased', p.x, p.y, { clickCount: n, button })
    }
    await sleep(120)
  }
  const type = async (text) => {
    await send('Input.insertText', { text })
    await sleep(120)
  }
  const key = async (k, { ctrl = false, shift = false } = {}) => {
    const code = k.length === 1 ? `Key${k.toUpperCase()}` : k
    const vk = k.length === 1 ? k.toUpperCase().charCodeAt(0) : { Escape: 27, Delete: 46, Enter: 13 }[k]
    const p = { key: k, code, windowsVirtualKeyCode: vk, modifiers: (ctrl ? 2 : 0) | (shift ? 8 : 0) }
    await send('Input.dispatchKeyEvent', { type: 'keyDown', ...p })
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p })
    await sleep(150)
  }
  /** Answers the startup questions (restore unsaved work, first-run card); one can follow the other. */
  const answerStartup = async () => {
    for (let quiet = 0; quiet < 8; quiet++) {
      const open = await js(`
        const button = store('projectFiles').recoveryPrompt
          ? $$('button').find((b) => b.textContent.trim() === 'Discard')
          : tid('tour-skip')
        button?.click()
        return !!button`)
      if (open) quiet = -1
      await sleep(250)
    }
  }
  const shot = async (name) => {
    if (!shots) return
    const r = await send('Page.captureScreenshot', { format: 'png' })
    if (!r.result) throw new Error(`no screenshot: ${r.error?.message}`)
    writeFileSync(join(shots, `${name}.png`), Buffer.from(r.result.data, 'base64'))
  }
  const close = async () => {
    clearTimeout(guard)
    ws.close()
    if (exited === null) child.kill()
    await sleep(800)
  }
  return { js, until, click, type, key, mouse, shot, answerStartup, send, errors, close, started, pid: child.pid }
}
