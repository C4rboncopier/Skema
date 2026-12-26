// Opens and runs every starter template in the built app and prints what happened, one line each.
//   node tools/check/templates.mjs <app.exe> <screenshot folder> <profile folder> [template id ...]
// `board:<part id>` in place of a template id runs a blank project with that board and its default sketch.
// Named templates get longer and may download the Pi's Python packages (14 MB); the full list does not.
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, ...only] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, limit: only.length ? 280 : 90 })
console.log('page after', Date.now() - app.started, 'ms')
await app.until(`return !!tid('viewport-3d')`, 'the 3D view', 90_000)
console.log('3D view after', Date.now() - app.started, 'ms')
await sleep(1500)
await app.shot('00-first-run')
await app.answerStartup()
await app.shot('01-editor')

await app.js(`store('projectFiles').openNewProjectDialog()`)
await sleep(500)
await app.shot('02-new-project')
const ids = await app.js(
  `return $$('button[data-testid^="template-"]').map((e) => e.dataset.testid.slice(9))`,
)
console.log(ids.length, 'templates')

for (const id of only.length ? only : ids) {
  try {
    // Saved state first, or the "unsaved changes" question covers the dialog.
    await app.js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
    const board = id.startsWith('board:') && id.slice(6)
    await app.click(`[data-testid="${board ? 'new-project-blank' : `template-${id}`}"]`)
    await app.until(
      `const f = store('projectFiles'); return !f.newProjectOpen && !f.loadingStep`,
      'the template to open',
    )
    await sleep(700)
    if (board) await app.js(`store('editor').requestQuickPlace('${board}')`)
    if (board) await app.until(`return store('project').parts.length === 1`, 'the board')
    await sleep(500)
    const run = Date.now()
    await app.click('[aria-label="Run simulation"]')
    // Boards other than the AVR ones first ask to download their compiler or Python packages.
    if (only.length) {
      await sleep(1500)
      await app.js(`$$('button').find((b) => b.textContent.trim() === 'Download and run')?.click()`)
    }
    const state = await app.until(
      `const s = store('simulation')
       const ask = $('[id$="core-download-title"], [id$="pi-packages-title"]')
       return s.status === 'running' ? 'running' : ask ? 'asks: ' + ask.textContent.trim() : s.lastError ? 'error' : null`,
      'the run to start',
      only.length ? 150_000 : 45_000, // a first compile with libraries takes over 12 s
    )
    const wait = Date.now() - run
    if (state.startsWith('asks')) {
      console.log(id, state)
      await app.shot(`tpl-${id}-asks`)
      await app.js(`$$('button').find((b) => /^(Later|Not now)$/.test(b.textContent.trim()))?.click()`)
      await sleep(400)
      continue
    }
    await sleep(2500)
    const s = await app.js(`
      const s = store('simulation')
      const lines = Object.values(s.serialLinesByBoardId).flat().slice(-3)
      return {
        parts: store('project').parts.length, status: s.status,
        error: s.lastError ? String(s.lastError.message ?? s.lastError).slice(0, 150) : null,
        time: s.formattedSimTime, ratio: +s.realTimeRatio.toFixed(2), fps: Math.round(store('editor').fps),
        packets: store('network').packets.length,
        serial: lines.map((l) => String(l.text ?? JSON.stringify(l)).slice(0, 60)),
        problems: store('editor').problems.map((p) => p.message ?? p.title ?? '').slice(0, 3),
      }`)
    console.log(id, `Run to running ${wait} ms`, JSON.stringify(s))
    await app.shot(`tpl-${id.replace(':', '-')}`)
  } catch (e) {
    console.log(id, 'FAILED:', e.message)
    await app.shot(`tpl-${id}-failed`)
  }
  await app.js(`const s = store('simulation'); if (s.status !== 'idle') s.stop()`)
}
console.log('page errors:', JSON.stringify([...new Set(app.errors)].slice(0, 20), null, 1))
await app.close()
