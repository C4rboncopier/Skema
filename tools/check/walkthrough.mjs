// Walks through the editor's features in the built app with real clicks and keys, and checks the result.
//   node tools/check/walkthrough.mjs <app.exe> <screenshot folder> <profile folder> [editor|running|all] [light|dark]
// Also lists text with too little contrast on every screen it photographs.
// Prints "ok" or "FAIL" per feature. docs/checks/features.md says what each one covers.
import { launch, sleep } from './app.mjs'
import { LOW_CONTRAST } from './contrast.mjs'

const [exe, shots, profiles, part, theme] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles })
const { js, until, click, type, key } = app
let failed = 0

const weak = new Map()
const photograph = app.shot
app.shot = async (name) => {
  for (const line of await js(LOW_CONTRAST)) if (!weak.has(line)) weak.set(line, name)
  await photograph(name)
}

async function check(name, body) {
  try {
    const detail = await body()
    console.log(`ok    ${name}${detail === undefined ? '' : ` — ${detail}`}`)
  } catch (e) {
    failed++
    console.log(`FAIL  ${name} — ${e.message}`)
    await app.shot(`fail-${name.replace(/\W+/g, '-')}`)
    await key('Escape')
  }
}
const expect = (ok, what) => {
  if (!ok) throw new Error(what)
}
/** Clicks the first visible button, tab or menu item whose text or label matches exactly. */
async function press(text, within = 'body') {
  await until(
    `const hit = $$(${JSON.stringify(`${within} button, ${within} [role="menuitem"], ${within} [role="tab"]`)})
       .find((e) => e.getClientRects().length && (e.textContent.trim() === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)}))
     $$('[data-walk]').forEach((e) => e.removeAttribute('data-walk'))
     hit?.setAttribute('data-walk', '')
     return !!hit`,
    `a "${text}" button`,
    5000,
  )
  await click('[data-walk]')
}
const run = (name, input) =>
  js(`return store('project').run(${JSON.stringify(name)}, ${JSON.stringify(input)})?.output ?? null`)
const parts = () => js(`return store('project').parts.length`)
const blank = async () => {
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await click('[data-testid="new-project-blank"]')
  await until(`return !store('projectFiles').newProjectOpen && !store('projectFiles').loadingStep`, 'a blank project')
}
const place = async (search, label) => {
  await js(`store('editor').openParts()`)
  await click('[aria-label="Search parts"]')
  await key('a', { ctrl: true })
  await type(search)
  await click(`[aria-label="Place ${label}"]`, { count: 2 })
  await sleep(500)
}

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await sleep(1200)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)

async function editor() {
// ---- Editor ----
// The Community tab is left out: it only shows in a build with a cloud address.
await check('side panel: room, assistant and back', async () => {
  await click('[data-testid="open-room"]')
  await app.shot('side-room')
  await click('[data-testid="open-assistant"]')
  await app.shot('side-assistant')
  await click('[data-testid="open-assistant"]')
  expect((await js(`return store('editor').sidePanel`)) === 'selection', 'the overview did not come back')
})
await check('add a part opens and closes the drawer', async () => {
  await click('[data-testid="add-part"]')
  await until(`return !!tid('parts-drawer')`, 'the drawer', 3000)
  await app.shot('parts-drawer')
  await click('[aria-label="Close parts"]')
  expect(!(await js(`return !!tid('parts-drawer')`)), 'the drawer stayed open')
})
await blank()
await check('place parts by double-click', async () => {
  await place('Uno', 'Uno R3 compatible')
  await place('LED 5mm', 'LED 5mm')
  expect((await parts()) === 2, `${await parts()} parts, expected 2`)
})
await check('drag a part into the room', async () => {
  await click('[aria-label="Search parts"]')
  await key('a', { ctrl: true })
  await type('LED 5mm')
  await sleep(300)
  const from = await js(`const r = label('Place LED 5mm').getBoundingClientRect(); return [r.x + 40, r.y + 30]`)
  const to = await js(`const r = tid('viewport-3d').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.6]`)
  await app.mouse('mousePressed', ...from)
  for (let i = 1; i <= 10; i++) {
    await app.mouse('mouseMoved', from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10, { buttons: 1 })
    await sleep(30)
  }
  await app.mouse('mouseReleased', ...to)
  await sleep(400)
  expect((await parts()) === 3, `${await parts()} parts, expected 3`)
})
await check('undo and redo', async () => {
  await click('[aria-label="Undo"]')
  expect((await parts()) === 2, 'undo did not remove the part')
  await click('[aria-label="Redo"]')
  expect((await parts()) === 3, 'redo did not bring it back')
})
await check('select all, duplicate, delete with keys', async () => {
  await js(`document.activeElement?.blur()`)
  await key('a', { ctrl: true })
  expect((await js(`return store('editor').selectedPartIds.length`)) === 3, 'Ctrl+A did not select 3')
  await app.shot('multi-select')
  await key('d', { ctrl: true })
  expect((await parts()) === 6, `${await parts()} parts after Ctrl+D, expected 6`)
  await key('Delete')
  expect((await parts()) === 3, `${await parts()} parts after Delete, expected 3`)
})
await js(`store('editor').closeParts()`)
for (const t of ['Pan', 'Move', 'Rotate', 'Wire', 'Select'])
  await check(`tool: ${t}`, async () => {
    await click(`[aria-label="${t}"]`)
    expect(await js(`return label('${t}').getAttribute('aria-pressed') === 'true'`), 'not active')
  })
for (const t of ['top', 'front', 'orbit'])
  await check(`camera: ${t}`, async () => {
    await click('[aria-label="Camera view"]')
    await click(`[data-testid="camera-${t}"]`)
    await sleep(500)
    expect((await js(`return store('project').project.scene.camera.preset`)) === t, 'the camera did not change')
  })
await check('full screen and Escape', async () => {
  await click('[aria-label="Full screen"]')
  expect(await js(`return store('editor').fullscreen`), 'not full screen')
  await js(`store('editor').clearPartSelection(); document.activeElement?.blur()`)
  await key('Escape')
  expect(!(await js(`return store('editor').fullscreen`)), 'Escape did not leave full screen')
})
await check('fold the strip and the side panel', async () => {
  await click('[aria-label="Fold the strip"]')
  await click('[aria-label="Hide side panel"]')
  await app.shot('folded')
  await click('[aria-label="Unfold the strip"]')
  await click('[aria-label="Show side panel"]')
  expect(await js(`return !store('editor').stripCollapsed && !store('editor').sideCollapsed`), 'something stayed folded')
})
for (const v of ['breadboard', 'split', 'dashboard', '3d'])
  await check(`view: ${v}`, async () => {
    await click(`[data-testid="view-${v}"]`)
    await sleep(500)
    await app.shot(`view-${v}`)
  })
await check('settings: six sections', async () => {
  await js(`document.activeElement?.blur()`)
  await key(',', { ctrl: true }).catch(() => undefined)
  await js(`store('editor').setSettingsOpen(true)`)
  for (const s of ['compilers', 'ai', 'graphics', 'hardware', 'privacy', 'account']) {
    await click(`[data-testid="settings-tab-${s}"]`)
    await sleep(250)
    await app.shot(`settings-${s}`)
  }
  for (const g of ['low', 'high']) {
    await click('[data-testid="settings-tab-graphics"]')
    await click(`[data-testid="graphics-${g}"]`)
    expect((await js(`return store('graphics').setting`)) === g, `graphics did not change to ${g}`)
  }
  await click('[aria-label="Close settings"]')
})

// ---- World ----
await check('time of day, zone, moving object, water, fire', async () => {
  await js(`store('editor').openSide('room')`)
  await press('Add zone')
  await run('add_moving_object', { kind: 'person' })
  await run('add_water_item', { kind: 'tank' })
  await run('add_fire_item', { kind: 'candle' })
  await sleep(600)
  await app.shot('world')
  const e = await js(`const p = store('project').project; return JSON.stringify([p.environment.zones?.length, p.environment.people?.length ?? p.environment.movingObjects?.length, p.water?.items?.length ?? p.environment.water?.items?.length, p.fire?.items?.length ?? p.environment.fire?.items?.length])`)
  return `zones, objects, water, fire: ${e}`
})
await check('part builder opens', async () => {
  await js(`store('editor').openParts()`)
  await press('New part')
  await until(`return $$('[role="dialog"][aria-label="Part builder"]').length`, 'the part builder', 5000)
  await app.shot('part-builder')
  await press('Cancel')
})

}

async function running() {
// ---- A running project: network, MQTT, serial, dashboard ----
await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
await click('[data-testid="template-parking-sensor"]')
await until(`return !store('projectFiles').newProjectOpen && !store('projectFiles').loadingStep`, 'the template')
await sleep(700) // the loading cover fades out and takes clicks until then
await click('[data-testid="strip-checks"]') // the run is recorded whatever the strip shows
await check('run', async () => {
  const t0 = Date.now()
  await click('[aria-label="Run simulation"]')
  await until(`return store('simulation').status === 'running'`, 'running', 45_000)
  return `${Date.now() - t0} ms`
})
await sleep(2500)
await check('editing is locked while running', async () =>
  expect(await js(`return store('simulation').isEditingLocked`), 'not locked'))
await check('live map: values, messages and speed of the line', async () => {
  await click('[data-testid="strip-map"]')
  const values = await until(`const v = Object.keys(store('systemMap').frame.values).length; return v`, 'live values')
  await app.shot('live-map')
  const stations = await js(`return $$('[data-station]').length`)
  expect(stations > 2, `${stations} stations`)
  return `${stations} stations, ${values} values`
})
await check('a station opens its part', async () => {
  const id = await js(`return $$('[data-station]').find((e) => store('project').project.parts.some((p) => p.id === e.dataset.station)).dataset.station`)
  await click(`[data-station="${id}"]`)
  expect((await js(`return store('editor').selectedPartId`)) === id, 'not selected')
})
for (const t of ['timeline', 'messages', 'plot', 'checks'])
  await check(`strip: ${t}`, async () => {
    await click(`[data-testid="strip-${t}"]`)
    await sleep(600)
    await app.shot(`strip-${t}`)
  })
await check('board: code and serial', async () => {
  await js(`const p = store('project').project.parts.find((x) => store('compiler').boards?.some((b) => b.id === x.id) || /uno|esp32|esp8266|nano|mega|pico/.test(x.partId)); store('editor').selectPart(p.id)`)
  for (const t of ['Code', 'Serial', 'Settings']) {
    await press(t, 'aside[aria-label="Side panel"]')
    await sleep(500)
    await app.shot(`board-${t}`)
  }
})
await check('serial and packets arrive', async () => {
  const r = await js(`return [Object.values(store('simulation').serialLinesByBoardId).flat().length, store('network').packets.length]`)
  expect(r[0] > 0 && r[1] > 0, `lines ${r[0]}, packets ${r[1]}`)
  return `${r[0]} lines, ${r[1]} packets`
})
await check('router outage and back', async () => {
  const connected = `store('network').state?.routers?.[0]?.connected`
  await js(`store('editor').openSide('network')`)
  await app.shot('network-panel')
  await click('[data-testid="router-row"] button[aria-label^="Outage"]')
  await press('Turn off now')
  await until(`return ${connected} === 0`, 'the device to drop off', 5000)
  await app.shot('router-off')
  await click('[data-testid="router-row"] button[aria-label$="back on"]')
  await until(`return ${connected} === 1`, 'the device to come back', 15_000)
})
await check('dashboard while running', async () => {
  await click('[data-testid="view-dashboard"]')
  await sleep(900)
  await app.shot('dashboard-running')
  await click('[data-testid="view-3d"]')
})
await check('a slow computer moves no button', async () => {
  const x = (ratio) => js(`const s = store('simulation'); s.realTimeRatio = ${ratio}
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return [$$('[aria-label="Pause simulation"]')[0].getBoundingClientRect().x, document.body.innerText.includes('runs at')]`)
  const [fast, quiet] = await x(1)
  const [slow, warned] = await x(0.3)
  expect(!quiet && warned, 'the warning did not follow the speed')
  expect(Math.abs(fast - slow) < 0.5, `Pause moved ${(slow - fast).toFixed(1)} px`)
})
await check('pause, step, stop', async () => {
  await click('[aria-label="Pause simulation"]')
  await sleep(600)
  const a = await js(`return String(store('simulation').simTimeNs)`)
  await click('[aria-label="Step simulation"]')
  await sleep(600)
  const b = await js(`return String(store('simulation').simTimeNs)`)
  expect(BigInt(b) > BigInt(a), 'step did not move time')
  await click('[aria-label="Stop simulation"]')
  expect((await js(`return store('simulation').status`)) === 'idle', 'did not stop')
  return `step moved ${Number(BigInt(b) - BigInt(a)) / 1e6} ms`
})

await check('timeline goes back to a moment after Stop', async () => {
  await click('[data-testid="strip-timeline"]')
  await sleep(400)
  const recorded = await js(`return String(store('systemMap').recordedNs)`)
  expect(BigInt(recorded) > 0n, 'nothing was recorded')
  await js(`store('systemMap').lookAt(BigInt('${recorded}') / 2n)`)
  await click('[data-testid="strip-map"]')
  await sleep(300)
  await app.shot('map-replay')
  expect(await js(`return Object.keys(store('systemMap').frame.values).length > 0`), 'no values at that moment')
  await js(`store('systemMap').lookAt(null)`)
})
await check('timeline open before Run: marker under the mouse, keeps its place', async () => {
  await click('[data-testid="strip-timeline"]')
  await click('[aria-label="Run simulation"]')
  await js(`store('simulation').setSpeed(4)`)
  // Longer than the 10 seconds the timeline shows.
  await until(`return Number(store('systemMap').recordedNs) > 12e9`, '12 recorded seconds', 40_000)
  const plot = await js(`const r = tid('timeline-plot').getBoundingClientRect(); return { x: r.x, y: r.y + 40, w: r.width }`)
  const x = plot.x + plot.w * 0.3
  await app.mouse('mousePressed', x, plot.y)
  await app.mouse('mouseReleased', x, plot.y)
  const marker = `const r = tid('timeline-marker')?.getBoundingClientRect(); return r ? r.x + r.width / 2 : -1`
  await sleep(200)
  const at = await js(marker)
  expect(Math.abs(at - x) < 2, `the marker is at ${at}, the mouse at ${x}`)
  await click('[data-testid="strip-map"]')
  await until(`return Number(store('systemMap').recordedNs - store('systemMap').cursorNs) > 12e9`, 'the run to go on', 30_000)
  await click('[data-testid="strip-timeline"]')
  await sleep(300)
  const back = await js(marker)
  expect(back >= plot.x - 2 && back <= plot.x + plot.w + 2, `the marker is at ${back}, outside the timeline`)
  await js(`store('systemMap').lookAt(null); store('simulation').setSpeed(1)`)
  await click('[aria-label="Stop simulation"]')
})
await check('a slightly moving click works on a zoomed map', async () => {
  await click('[data-testid="strip-map"]')
  await click('[aria-label="Zoom in"]')
  const s = await js(`const e = $$('[data-station]').find((e) => { const p = store('project').project.parts.find((p) => p.id === e.dataset.station); const r = e.querySelector('rect').getBoundingClientRect(); const b = e.closest('svg').getBoundingClientRect(); return p && r.x > b.x + 20 && r.right < b.right - 60 && r.y > b.y + 40 && r.bottom < b.bottom - 10 }); const r = e.querySelector('rect').getBoundingClientRect(); store('editor').clearPartSelection(); return { id: e.dataset.station, x: r.x + r.width / 2, y: r.y + r.height / 2 }`)
  await app.mouse('mousePressed', s.x, s.y)
  await app.mouse('mouseMoved', s.x + 1, s.y + 1, { buttons: 1 })
  await app.mouse('mouseReleased', s.x + 1, s.y + 1)
  await sleep(200)
  expect((await js(`return store('editor').selectedPartId`)) === s.id, `${s.id} was not selected`)
})
await check('build it for real', async () => {
  await js(`store('editor').clearPartSelection(); store('editor').openSide('selection')`)
  await click('[data-testid="open-build-guide"]')
  await sleep(400)
  await app.shot('build-guide')
  await js(`store('buildGuide').open = false`)
})

// ---- Menus and dialogs ----
await check('help: lesson, tour, feedback', async () => {
  await click('[data-testid="top-bar-help"]')
  await click('[data-testid="help-lesson"]')
  await until(`return !!tid('lesson-panel')`, 'the lesson', 4000)
  await app.shot('lesson')
  await js(`store('onboarding').closeLesson()`)
  await click('[data-testid="top-bar-help"]')
  await click('[data-testid="help-feedback"]')
  await until(`return !!tid('feedback-dialog')`, 'the feedback form', 4000)
  await key('Escape')
  await js(`store('onboarding').feedbackOpen = false`)
  await sleep(600)
  await click('[data-testid="top-bar-help"]')
  await click('[data-testid="help-tour"]')
  await sleep(500)
  await app.shot('tour')
  await js(`store('onboarding').finishTour()`)
})
await check('project menu', async () => {
  await click('[aria-label="Project menu"]')
  await sleep(300)
  await app.shot('project-menu')
  await key('Escape')
})
await check('diagnostics', async () => {
  await click('[data-testid="top-bar-help"]')
  await click('[data-testid="help-diagnostics"]')
  await sleep(300)
  await app.shot('diagnostics')
  await key('Escape')
  await js(`store('editor').diagnosticsOpen = false`)
})

}

if (part !== 'running') await editor()
if (part !== 'editor') await running()
for (const [line, name] of weak) console.log(`low contrast on ${name}: ${line}`)
console.log(`\n${failed} failed. Page errors: ${JSON.stringify([...new Set(app.errors)].slice(0, 20))}`)
await js(`store('project').markSaved()`)
await app.close()
