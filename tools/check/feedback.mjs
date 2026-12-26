// The changes of versions 0.4.0 to 0.4.2 in the built app, with real clicks: jumper kinds, holding a button, burning
// chips, the libraries window and the new boards.
//   node tools/check/feedback.mjs <app.exe> <screenshot folder> <profile folder> [light|dark] [online]
// "online" also searches and installs a small library, builds a sketch with it, and removes it again.
import { launch, sleep } from './app.mjs'

const [exe, shots, profiles, theme, online] = process.argv.slice(2)
const app = await launch(exe, { shots, profiles, limit: online ? 330 : 170 })
const { js, until, click, key, mouse } = app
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
const run = (name, input) => js(`store('project').run(${JSON.stringify(name)}, ${JSON.stringify(input)})`)
const pin = (ref) => {
  const [partInstanceId, pinId] = ref.split('.')
  return { partInstanceId, pinId }
}
const place = async (id, partId, x, z, name = id) => {
  await run('add_part', { id, partId, name })
  await run('move_part', { id, transform: { position: [x, 0, z], rotation: [0, 0, 0, 1], scale: 1 } })
}
const open = async (template) => {
  await js(`if (store('simulation').isEditingLocked) $$('button').find((b) => b.textContent.trim() === 'Stop')?.click()`)
  await js(`store('project').markSaved(); store('projectFiles').openNewProjectDialog()`)
  await click(`[data-testid="${template}"]`)
  await until(`return !store('projectFiles').newProjectOpen && !store('projectFiles').loadingStep`, 'the project')
  await sleep(500)
}
const press = (text) =>
  js(`const b = $$('button').find((b) => b.textContent.trim() === ${JSON.stringify(text)} && b.getClientRects().length)
      b?.click(); return !!b`)

await until(`return !!tid('viewport-3d')`, 'the 3D view', 60_000)
await sleep(1000)
await app.answerStartup()
if (theme) await js(`store('theme').setSetting('${theme}')`)

await open('template-half-adder')
await click('[data-testid="view-breadboard"]')
await sleep(900)
await app.shot('1-breadboard')

await check('new wires follow the picked jumper', async () => {
  await js(`store('editor').setActiveTool('wire')`)
  await click('[data-testid="jumper-clips"]')
  await click('[aria-label="Colour of new wires"] [role="radio"]:nth-child(4)')
  await app.shot('2-jumper-picker')
  const before = await js(`return store('project').project.wires.length`)
  const kinds = []
  for (const [a, b] of [['a58', 'a60'], ['b58', 'b60']]) {
    for (const hole of [a, b]) await click(`[data-testid="pin-2d"][data-pin="${hole}"]`)
    await sleep(200)
    kinds.push(await js(`const w = store('project').project.wires.at(-1); return JSON.stringify([w.endA, w.endB, w.style, w.color])`))
  }
  expect((await js(`return store('project').project.wires.length`)) === before + 2, 'the wires were not added')
  expect(kinds[0] === kinds[1] && /clip/.test(kinds[0]), `the wires differ: ${kinds}`)
  await js(`store('project').undo(); store('project').undo(); store('editor').setActiveTool('select')`)
  return kinds[0]
})

await check('a held button stays down until it is clicked again', async () => {
  await press('Run')
  await until(`return store('simulation').isEditingLocked && store('simulation').status !== 'compiling'`, 'the run')
  await sleep(900)
  const at = await js(`
    const g = $$('[data-press]')[0]; if (!g) return null
    const r = g.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`)
  expect(at, 'no button in the drawing')
  const shiftClick = async (modifiers) => {
    await mouse('mousePressed', at.x, at.y, { modifiers })
    await sleep(60)
    await mouse('mouseReleased', at.x, at.y, { modifiers })
    await sleep(500)
  }
  const state = () => js(`const s = store('simulation'); return [s.heldControls.size, s.pressedButtonIds.size, s.ledBrightnessByPartId['led-sum'] > 0.1].join()`)
  await shiftClick(8)
  const held = await state()
  await app.shot('3-held-button')
  await shiftClick(0)
  const free = await state()
  expect(held === '1,1,true' && free === '0,0,false', `held ${held}, let go ${free}`)
})

await check('in 3D: a held button lights up, pin bubbles stay under the panels', async () => {
  await click('[data-testid="view-3d"]')
  const id = await js(`return store('project').project.parts.find((p) => p.partId === 'button_6x6').id`)
  await js(`store('editor').selectPart('${id}')`)
  await key('f')
  await js(`store('editor').selectPart(null)`)
  await sleep(700)
  await app.shot('3a-button')
  await js(`store('simulation').setHeld('${id}', true)`)
  await sleep(500)
  await app.shot('3b-held-button-3d')
  await js(`store('simulation').setHeld('${id}', false); store('editor').openParts()`)
  await sleep(500)
  // Put a bubble in the middle of the open parts panel and ask what is on top there.
  const top = await js(`
    const bubble = tid('pin-badge'), search = $('input[placeholder="Find a part"]')
    if (!bubble) return 'no bubble'
    const at = search.getBoundingClientRect(), scene = bubble.offsetParent.getBoundingClientRect()
    const x = at.x + at.width / 2, y = at.y + at.height / 2
    Object.assign(bubble.style, { left: x - scene.x + 'px', top: y - scene.y + 10 + 'px', pointerEvents: 'auto' })
    const all = document.elementsFromPoint(x, y)
    return !all.includes(bubble) ? 'the bubble is not there' : all.indexOf(search) < all.indexOf(bubble) ? 'panel' : 'bubble'`)
  await app.shot('3c-bubble-and-panel')
  await js(`store('editor').closeParts?.()`)
  expect(top === 'panel', top)
})

await check('Settings: the list of pins uses the whole panel', async () => {
  await press('Stop')
  await sleep(400)
  await js(`store('editor').selectPart('uno-1'); store('editor').openPartTab('about')`)
  await sleep(500)
  await app.shot('3d-pins')
  const list = await js(`const e = $('section[aria-label="Pins"] ul'); return [e.children.length, e.scrollHeight - e.clientHeight].join()`)
  await js(`store('editor').selectPart(null)`)
  expect(list === '38,0', list)
})

await check('the half adder burns on 20 V, and Checks says why', async () => {
  await press('Stop')
  await sleep(400)
  // Same circuit, fed by a bench supply in place of the Uno.
  await js(`
    const p = store('project')
    const wires = p.project.wires.filter((w) => w.from.partInstanceId === 'uno-1' || w.to.partInstanceId === 'uno-1')
    const ends = wires.map((w) => (w.from.partInstanceId === 'uno-1' ? [w.from, w.to] : [w.to, w.from]))
    for (const w of wires) p.run('remove_wire', { id: w.id })
    p.run('remove_part', { id: 'uno-1' })
    p.run('add_part', { id: 'psu', partId: 'bench_psu', name: 'Bench supply' })
    p.run('move_part', { id: 'psu', transform: { position: [-0.06, 0, -0.17], rotation: [0, 0, 0, 1], scale: 1 } })
    p.run('set_part_property', { id: 'psu', key: 'v_set', value: 20 })
    ends.forEach(([own, hole], i) => p.run('add_wire', {
      id: 'supply-' + i, from: { partInstanceId: 'psu', pinId: own.pinId.startsWith('GND') ? 'negative' : 'positive' }, to: hole }))`)
  await click('[data-testid="view-3d"]')
  await js(`store('editor').selectPart('u1')`)
  await key('f')
  await js(`store('editor').selectPart(null)`)
  await press('Run')
  await sleep(1400)
  await app.shot('4-smoking')
  await until(`return Object.values(store('simulation').damageByPartId).filter((d) => d.burnt).length >= 2`, 'burnt chips', 15_000)
  await sleep(500)
  await app.shot('5-burnt')
  await click('[data-testid="view-breadboard"]')
  await sleep(900)
  await app.shot('6-burnt-breadboard')
  return js(`return Object.entries(store('simulation').damageByPartId).filter(([, d]) => d.burnt).map(([id, d]) => id + ': ' + d.reason).join(' | ')`)
})

await check('the new boards run their own code side by side', async () => {
  await press('Stop')
  await sleep(300)
  await click('[data-testid="view-3d"]')
  await open('new-project-blank')
  await until(`return store('project').project.parts.length === 0`, 'an empty project')
  const boards = ['uno_r4_minima', 'uno_r4_wifi', 'd1_mini', 'esp32_c3_supermini', 'esp32_s3_devkitc', 'xiao_rp2040']
  for (const [i, id] of boards.entries()) await place(id, id, ((i % 3) - 1) * 0.09, i < 3 ? -0.05 : 0.04)
  await js(`for (const part of store('project').project.parts) store('compiler').updateBoardSource(part,
    'void setup() { Serial.begin(115200); pinMode(LED_BUILTIN, OUTPUT); }\\nint n = 0;\\nvoid loop() { Serial.print("' + part.id + ' "); Serial.println(n++); digitalWrite(LED_BUILTIN, n % 2); delay(200); }\\n', true)`)
  // The RP2040 compiler is a separate download; without it that board stays out.
  const missing = await js(`return store('compiler').pendingCorePrompt?.id ?? null`)
  if (missing) {
    await press('Later')
    await run('remove_part', { id: 'xiao_rp2040' })
    boards.pop()
  }
  await press('Run')
  await until(`return store('simulation').status === 'running'`, 'the run', 70_000)
  await sleep(2500)
  await app.shot('6b-new-boards')
  const text = await js(`return JSON.stringify(store('simulation').serialLinesByBoardId, (_, v) => (typeof v === 'bigint' ? 0 : v))`)
  const silent = boards.filter((id) => !text.includes(id + ' 3'))
  expect(silent.length === 0, `nothing from ${silent}: ${text.slice(0, 200)}`)
  return boards.join(', ')
})

const TEXT_AND_DAC = `#include <ArduinoGraphics.h>
#include <Arduino_LED_Matrix.h>
ArduinoLEDMatrix matrix;
void setup() {
  Serial.begin(115200);
  matrix.begin();
  matrix.beginDraw();
  matrix.stroke(0xFFFFFFFF);
  matrix.textFont(Font_5x7);
  matrix.beginText(0, 1, 0xFFFFFF);
  matrix.print("Hi");
  matrix.endText();
  matrix.endDraw();
  analogWriteResolution(12);
  analogWrite(DAC, 2048);
}
void loop() { delay(200); Serial.println(analogRead(A1)); }
`
const NEOPIXEL = `#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel light(1, 48, NEO_GRB + NEO_KHZ800);
void setup() { light.begin(); light.setPixelColor(0, 200, 0, 100); light.show(); }
void loop() { delay(100); }
`
const ETHERNET = `#include <SPI.h>
#include <Ethernet.h>
byte mac[] = {0xDE, 0xAD, 0xBE, 0xEF, 0xFE, 0xED};
void setup() { Serial.begin(115200); Ethernet.begin(mac); Serial.print("IP "); Serial.println(Ethernet.localIP()); }
void loop() { delay(100); }
`
await check('Uno R4 and ESP32-S3: text, a steady voltage, a colour light and Ethernet', async () => {
  await press('Stop')
  await sleep(300)
  await open('new-project-blank')
  await until(`return store('project').project.parts.length === 0`, 'an empty project')
  await place('wifi', 'uno_r4_wifi', -0.09, 0)
  await place('s3', 'esp32_s3_devkitc', 0, 0)
  await place('minima', 'uno_r4_minima', 0.09, 0)
  await place('router', 'wifi_router', 0, -0.2)
  await run('add_part', { id: 'eth', partId: 'shield_ethernet', name: 'eth' })
  await run('mount_part', { id: 'eth', hostId: 'minima' })
  await run('add_wire', { id: 'dac', from: pin('wifi.A0'), to: pin('wifi.A1') })
  await js(`const code = ${JSON.stringify({ wifi: TEXT_AND_DAC, s3: NEOPIXEL, minima: ETHERNET })}
    for (const part of store('project').project.parts)
      if (code[part.id]) store('compiler').updateBoardSource(part, code[part.id], true)`)
  await press('Run')
  await until(`return store('simulation').status === 'running'`, 'the run', 70_000)
  await sleep(3000)
  await js(`store('editor').selectPart('wifi')`)
  await key('f')
  await js(`store('editor').selectPart(null)`)
  await sleep(700)
  await app.shot('6c-matrix-text')
  await js(`store('editor').selectPart('s3')`)
  await key('f')
  await js(`store('editor').selectPart(null)`)
  await sleep(700)
  await app.shot('6d-colour-light')
  const now = await js(`const s = store('simulation')
    const text = (id) => JSON.stringify(s.serialLinesByBoardId[id] ?? [], (_, v) => (typeof v === 'bigint' ? 0 : v))
    const { cols, lit } = s.partVisualByPartId.wifi.dots
    return { row: Array.from(lit).slice(cols * 3, cols * 4).map((v) => (v ? '#' : '.')).join(''),
      a0: s.livePinReadingsByPartId.wifi.A0.label, a1: text('wifi').match(/\\d{3}/g)?.at(-1),
      rgb: s.boardLedsByPartId.s3.rgb?.map((v) => +v.toFixed(2)).join(), ip: text('minima').match(/IP [\\d.]+/)?.[0] }`)
  const seen = JSON.stringify(now)
  expect(now.row === '####..##....' && now.a0 === '2.50 V' && Math.abs(now.a1 - 512) < 4, seen)
  expect(now.rgb === '1,0,0.5' && now.ip?.startsWith('IP 192.168.'), seen)
  return seen
})

/** The Code tab of a board alone in a new project, with this sketch in it. */
const codeOf = async (partId, source) => {
  await open('new-project-blank')
  await until(`return store('project').project.parts.length === 0`, 'an empty project')
  await place('board', partId, 0, 0, 'Board')
  await js(`const part = store('project').project.parts[0]
    store('compiler').updateBoardSource(part, ${JSON.stringify(source)}, true); store('editor').selectPart('board')`)
  await until(`const b = $$('button, [role="tab"]').find((b) => b.textContent.trim() === 'Code' && b.getClientRects().length); b?.click(); return !!b`, 'the Code tab')
  await until(`return !!tid('open-libraries')`, 'the Libraries button')
}
const compile = async () => {
  await press('Compile')
  await sleep(300)
  await until(`return !store('compiler').isCompiling`, 'the compiler', 120_000)
  return js(`const r = store('compiler').getBuildState('board')
    return { ok: r?.lastResult?.success, text: JSON.stringify(r?.diagnostics ?? '').slice(0, 300) }`)
}
const installed = () => js(`return store('libraries').installed.filter((l) => !l.bundled).map((l) => l.name)`)

await check('libraries: the window lists what comes with Skema', async () => {
  await codeOf('uno', 'void setup() {}\nvoid loop() {}\n')
  await click('[data-testid="open-libraries"]')
  const n = await until(`return store('libraries').installed.length`, 'the list')
  await sleep(400)
  await app.shot('7-libraries')
  return `${n} libraries`
})

if (online) {
  const before = await installed()
  const wanted = ['Bounce2', 'OneButton']
  const mine = wanted.filter((name) => !before.includes(name))
  await check('libraries: search the Arduino list and install one', async () => {
    await click('[data-testid="library-search"]')
    const asked = Date.now()
    await app.type('Bounce2')
    await until(`return store('libraries').shownOnline.length > 0 || store('libraries').error`, 'an answer', 60_000)
    const took = Date.now() - asked
    await app.shot('8-library-search')
    if (!mine.includes('Bounce2')) return 'already there'
    await js(`const row = $$('[data-library="Bounce2"] button').find((b) => /Install/.test(b.textContent)); row.click()`)
    await until(`return store('libraries').installed.some((l) => l.name === 'Bounce2')`, 'the install', 60_000)
    return `found in ${took} ms`
  })
  await check('libraries: add one from a GitHub address', async () => {
    if (!mine.includes('OneButton')) return 'already there'
    await js(`store('libraries').query = 'https://github.com/mathertel/OneButton'`)
    await click('[data-testid="library-add-address"]')
    await until(`return !store('libraries').busy && (store('libraries').error || store('libraries').installed.some((l) => l.name === 'OneButton'))`, 'the library', 60_000)
    const error = await js(`return store('libraries').error`)
    expect(!error, error)
    await sleep(300)
    await app.shot('9-library-added')
  })
  const sketch = `#include <Bounce2.h>
#include <OneButton.h>
Bounce2::Button button;
OneButton knob(2);
void setup() { Serial.begin(9600); button.attach(4, INPUT_PULLUP); button.interval(5); }
void loop() { button.update(); if (button.pressed()) Serial.println(knob.getNumberClicks()); }
`
  await check('libraries: a sketch builds with both on an Uno', async () => {
    await js(`store('libraries').open = false`)
    await sleep(600)
    await codeOf('uno', sketch)
    const r = await compile()
    expect(r.ok, r.text)
  })
  await check('libraries: and on an ESP32', async () => {
    await codeOf('esp32_devkit_v1', sketch)
    const r = await compile()
    expect(r.ok, r.text)
  })
  await check('libraries: remove them again', async () => {
    await click('[data-testid="open-libraries"]')
    await sleep(500)
    for (const name of mine) {
      if (!(await installed()).includes(name)) continue
      await click(`[aria-label="Remove ${name}"]`)
      await until(`return !store('libraries').busy && !store('libraries').installed.some((l) => l.name === '${name}')`, 'the removal')
    }
    expect((await installed()).join() === before.join(), `left: ${await installed()}`)
  })
}

console.log(failed ? `${failed} failed` : 'all ok')
if (app.errors.length) console.log('page errors:', app.errors)
app.close()
process.exit(failed ? 1 : 0)
