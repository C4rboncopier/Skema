import arm from './data/arm.json'
import page from './data/page.json'
import { ALL_WELL, whatHappens } from './mapSays'
import { pulse } from './pulse'

const JOINT_LINES = ['joint-base', 'joint-shoulder', 'joint-elbow'].map((id) =>
  page.map.lines.findIndex((l) => l.to === id),
)
const BUS = page.map.lines.findIndex((l) => l.signal === 'bus')
const RELAY = page.map.lines.findIndex((l) => l.to === 'relay-1' && l.from === 'uno-1')
const MAGNET = page.map.lines.findIndex((l) => l.from === 'magnet-1')
const ON_MS = arm.lines[3]![0]!
const OFF_MS = arm.lines[9]![0]!

/** The live map: lines can be cut, and the recorded run goes over what is left. */
export function startMap(figure: HTMLElement, calm: () => boolean, moved: () => void) {
  const $ = <T extends Element>(selector: string) => figure.querySelector<T>(selector)!
  const lines = [...figure.querySelectorAll<SVGGElement>('[data-cut]')]
  const button = $<HTMLButtonElement>('.map-run')
  const result = $<HTMLElement>('.map-says')
  const said = $<SVGTextElement>('.map-uno')
  let cut: number | null = null
  let start: number | null = null
  let shown = 0
  let frame = 0

  const works = (line: number) => cut !== line && !(cut === BUS && line !== BUS)
  const path = (line: number) => lines[line]!.querySelector<SVGPathElement>('.wire')!
  const busy = (line: number, on: boolean) => {
    const group = lines[line]!
    if (group.classList.contains('busy') === on) return false
    group.classList.toggle('busy', on)
    return on
  }

  let nextPulse = 0
  const step = (time: number) => {
    frame = 0
    if (start === null) return
    const ms = Math.max(0, time - start)
    shown = ms
    moved()
    const at = Math.min(arm.frames.length - 1, Math.floor(ms / arm.frameMs))
    const [now, before] = [arm.frames[at]!, arm.frames[Math.max(0, at - 2)]!]
    const turning = now.map((v, i) => Math.abs(v - before[i]!) > 0.02)
    const beat = ms >= nextPulse
    if (beat) nextPulse = ms + 420
    turning.forEach((moves, i) => {
      const line = JOINT_LINES[i]!
      busy(line, moves && works(line))
      if (beat && moves && works(line) && !calm()) pulse(path(line), { delay: 260 })
    })
    const steps = turning.some(Boolean) && works(BUS)
    busy(BUS, steps)
    if (beat && steps && !calm()) pulse(path(BUS), { ms: 520 })
    const holds = ms >= ON_MS && ms < OFF_MS
    const relay = holds && works(RELAY)
    if (busy(RELAY, relay) && !calm()) pulse(path(RELAY))
    if (busy(MAGNET, relay && works(MAGNET)) && !calm())
      pulse(path(MAGNET), { back: true, delay: 300 })
    said.textContent = arm.said.findLast((s) => ms >= s.ms)?.text ?? ''
    if (ms < arm.ms) frame = requestAnimationFrame(step)
    else stop()
  }
  const stop = () => {
    start = null
    button.disabled = false
    button.textContent = 'Run the arm'
    lines.forEach((_, i) => busy(i, false))
  }
  const run = () => {
    start = performance.now()
    nextPulse = 0
    button.disabled = true
    button.textContent = 'Running'
    frame ||= requestAnimationFrame(step)
  }

  const toggle = (line: number) => {
    cut = cut === line ? null : line
    lines.forEach((group, i) => {
      group.classList.toggle('cut', i === cut)
      group.setAttribute('aria-pressed', String(i === cut))
      group.classList.toggle('dead', i !== cut && !works(i))
    })
    result.textContent = cut === null ? ALL_WELL : whatHappens(page.map.lines[cut]!)
    run()
  }
  lines.forEach((group, i) => {
    group.addEventListener('click', () => toggle(i))
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      toggle(i)
    })
  })
  button.addEventListener('click', run)

  const first = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return
      first.disconnect()
      if (start === null) run()
    },
    { threshold: 0.7 },
  )
  first.observe($('svg'))

  return {
    /** What the arm beside the map does now. */
    arm: () => ({
      runMs: calm() ? 5600 : shown,
      still: JOINT_LINES.map((line) => !works(line)),
      magnet: works(RELAY) && works(MAGNET),
    }),
  }
}
