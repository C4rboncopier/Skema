import arm from './data/arm.json'
import type { Arm, StageName } from './arm'
import { startDownload } from './get'
import { startMap } from './map'
import { startGround } from './ground'
import { startRoom } from './room'
import { beside, pathOf, progressAt, route, type Stop } from './route'
import { startProjects } from './projects'
import { startShelf } from './shelf'
import { startTheme } from './theme'
import { startViews } from './views'

const $ = <T extends Element>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector)!
const $$ = <T extends Element>(selector: string, root: ParentNode = document) => [
  ...root.querySelectorAll<T>(selector),
]
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (v: number) => Math.min(1, Math.max(0, v))

/* ---- The line ---- */

const svg = $<SVGSVGElement>('.line')
const stations = $$<HTMLElement>('[data-station]')
const stopOf = (station: HTMLElement) => station.querySelector<HTMLElement>('.stop')
const links = $$<HTMLAnchorElement>('.stops a')
const linkName = $('.stops-name')
let coloured: SVGPathElement[] = []
let progress: (y: number) => number = () => 1
let heights: { station: HTMLElement; y: number }[] = []

function drawRoute() {
  const page = scrollY
  const centre = (el: Element) => {
    const box = el.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 + page }
  }
  const header = $('.top').getBoundingClientRect()
  const logo = $('.logo').getBoundingClientRect()
  const stops: Stop[] = [{ x: logo.left + logo.width / 2, y: header.height / 2 }]
  heights = []
  for (const station of stations) {
    const box = station.getBoundingClientRect()
    const stop = stopOf(station)
    const at = stop ? centre(stop) : stops[0]!
    heights.push({ station, y: at.y })
    // The line crosses the page in the empty space above the next station.
    const space = parseFloat(getComputedStyle(station).paddingTop)
    if (stop) stops.push({ ...at, crossAt: box.top + page + space * 0.36 })
  }
  const points = route(stops)
  const wide = parseFloat(getComputedStyle(svg).getPropertyValue('--line')) || 8
  const gap = wide * 0.72
  progress = progressAt(points)
  const height = document.documentElement.scrollHeight
  svg.setAttribute('height', String(height))
  const [red, blue] = [pathOf(beside(points, gap)), pathOf(beside(points, -gap))]
  svg.innerHTML = [
    ['track', red],
    ['track', blue],
    ['red', red],
    ['blue', blue],
  ]
    .map(([name, d]) => `<path class="${name}" d="${d}" pathLength="1" />`)
    .join('')
  coloured = $$<SVGPathElement>('.red, .blue', svg)
  for (const path of coloured) path.style.strokeDasharray = '1 1'
}

/** The line leaves the logo when the page opens. */
let opened = calm.matches || scrollY > 0 ? 1 : 0
function openLine(start: number) {
  const step = (time: number) => {
    opened = clamp((time - start) / 1700)
    drawProgress()
    if (opened < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

function drawProgress() {
  const { innerHeight: h } = window
  const end = Math.max(1, document.documentElement.scrollHeight - h)
  const down = clamp(scrollY / end)
  const head = scrollY + h * (0.62 + 0.38 * down ** 8)
  const shown = calm.matches ? 1 : progress(head) * (1 - (1 - opened) ** 4)
  for (const path of coloured) path.style.strokeDashoffset = String(1 - shown)

  let current = stations[0]!
  for (const { station, y } of heights) {
    station.classList.toggle('reached', calm.matches || head >= y)
    if (scrollY + h * 0.6 >= y || down > 0.995) current = station
  }
  for (const link of links) {
    const here = link.hash === `#${current.id}`
    if (here) link.setAttribute('aria-current', 'true')
    else link.removeAttribute('aria-current')
    if (here && !link.closest('ol')!.matches(':hover')) linkName.textContent = link.textContent
  }
}
for (const link of links) {
  link.addEventListener('mouseenter', () => (linkName.textContent = link.textContent))
  link.addEventListener('mouseleave', () => drawProgress())
}

/* ---- The arm ---- */

const canvas = document.createElement('canvas')
canvas.setAttribute('role', 'img')
canvas.setAttribute('aria-label', 'Robot arm made of parts from Skema')
let robot: Arm | null = null
let stageName: StageName | null = null
const stages = $$<HTMLElement>('[data-stage]')
const lines = $$<HTMLElement>('[data-line]')
const run = $<HTMLElement>('.run')
const codeBox = $<HTMLElement>('.run-code')

function showLine(ms: number | null) {
  const at = ms === null ? -1 : arm.lines.findLastIndex(([from]) => ms >= from!)
  const index = at < 0 ? -1 : arm.lines[at]![1]!
  lines.forEach((el, i) => el.classList.toggle('now', i === index))
  const said = ms === null ? undefined : arm.said.findLast((s) => ms >= s.ms)
  $('.said').textContent = said?.text ?? 'Waiting'
  $('.clock').textContent = `${((ms ?? 0) / 1000).toFixed(1)} s`
}

/** The arm with all its lines. */
const WHOLE = { still: [false, false, false], magnet: true } as const

/** How far the reader is through the sketch: it runs while the code stands still. */
function runTime(): number | null {
  if (calm.matches) return null
  const box = run.getBoundingClientRect()
  const stands = parseFloat(getComputedStyle(codeBox).top)
  // Where the code would be if it did not stand still.
  const own =
    $('.run-text').getBoundingClientRect().bottom + parseFloat(getComputedStyle(codeBox).marginTop)
  const from = own - stands
  const length = box.bottom - own - codeBox.offsetHeight
  if (from > innerHeight * 0.25) return null
  return clamp(-from / (length * 0.94)) * arm.ms
}

function moveArm() {
  // The stage that fills most of the window has the arm.
  let best: HTMLElement | null = null
  let most = 0
  for (const el of stages) {
    const box = el.getBoundingClientRect()
    const seen = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0)
    if (seen > most) [best, most] = [el, seen]
  }
  const ms = runTime()
  if (!robot) return showLine(ms)
  robot.pause(!best)
  if (!best) return
  const name = best.dataset.stage as StageName
  if (name !== stageName) {
    stageName = name
    best.append(canvas)
    robot.show(name)
  }
  if (most > innerHeight * 0.25) robot.begin(ms === null && name === 'ride' && !calm.matches)
  const box = best.getBoundingClientRect()
  const seen = clamp((innerHeight - box.top) / (innerHeight * 0.5 + box.height * 0.5))
  if (name === 'ride') {
    const way = clamp(scrollY / Math.max(1, $<HTMLElement>('.hero').offsetHeight * 0.92))
    robot.set({ ...WHOLE, runMs: ms, apart: 0, near: calm.matches ? 1 : way })
  }
  if (name === 'map') robot.set({ apart: 0, pointer: null, ...mapView.arm() })
  if (name === 'list') {
    robot.set({
      ...WHOLE,
      runMs: null,
      apart: calm.matches ? 1 : clamp((seen - 0.45) * 2.4),
      pointer: null,
    })
  }
  if (name === 'end')
    robot.set({
      ...WHOLE,
      runMs: calm.matches ? 5600 : 3400 + clamp((seen - 0.4) * 1.8) * 3600,
      apart: 0,
    })
  showLine(ms)
}

async function startArm() {
  const { createArm } = await import('./arm')
  stages[0]!.append(canvas)
  robot = await createArm(canvas)
  moveArm()
  const hero = $<HTMLElement>('.ride')
  hero.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || calm.matches) return
    const box = canvas.getBoundingClientRect()
    robot!.set({
      pointer: {
        x: ((event.clientX - box.left) / box.width) * 2 - 1,
        y: 1 - ((event.clientY - box.top) / box.height) * 2,
      },
    })
  })
  hero.addEventListener('pointerleave', () => robot!.set({ pointer: null }))
  new ResizeObserver(() => robot!.resize()).observe(canvas)
}

/* ---- The other stations ---- */

const isCalm = () => calm.matches
const roomView = startRoom($('#room'), isCalm)
const ground = startGround(isCalm)
const mapView = startMap($('[data-map]'), isCalm, () => {
  if (stageName === 'map') robot?.set(mapView.arm())
})
startDownload()
const shelf = startShelf($('[data-shelf]'), isCalm)
const views = startViews($('#inside'), isCalm)
startProjects($('#projects'), isCalm)

const rows = $$<HTMLElement>('.list li')
for (const row of rows) {
  row.addEventListener('pointerenter', () => robot?.set({ picked: row.dataset.part || null }))
  row.addEventListener('pointerleave', () => robot?.set({ picked: null }))
}
/** The list is ticked off while the arm comes apart. */
function tickList() {
  const box = $('.list').getBoundingClientRect()
  const line = innerHeight * 0.72
  const part = calm.matches ? 1 : (line - box.top) / box.height
  rows.forEach((row, i) => row.classList.toggle('got', part >= (i + 0.5) / rows.length))
}

/* ---- Colours ---- */

startTheme(isCalm, () => {
  robot?.colours()
  roomView.colours()
  ground?.colours()
  shelf.colours()
  views.colours()
})

/* ---- Go ---- */

let due = 0
const update = () => {
  due ||= requestAnimationFrame(() => {
    due = 0
    drawProgress()
    moveArm()
    tickList()
  })
}
const relayout = () => {
  drawRoute()
  update()
}
relayout()
addEventListener('scroll', update, { passive: true })
new ResizeObserver(relayout).observe(document.body)
calm.addEventListener('change', relayout)
void document.fonts.ready.then(relayout)
if (opened < 1) openLine(performance.now())
void startArm().catch(() => {
  // No 3D here: a picture of the arm takes its place.
  canvas.remove()
  document.documentElement.classList.add('no-3d')
})
