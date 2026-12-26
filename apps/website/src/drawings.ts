import { GLYPHS } from '../../desktop/src/icons/glyphs.ts'
import page from './data/page.json' with { type: 'json' }

/** The drawings that are written into the page while it is built. */

/** An icon of the app (`apps/desktop/src/icons`). */
export function icon(name: keyof typeof GLYPHS): string {
  const pieces = GLYPHS[name].split('|').map((piece) => {
    const [kind, x, y, r] = piece.split(' ')
    if (kind === 'o') return `<circle cx="${x}" cy="${y}" r="${r}"/>`
    if (kind === '.') return `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`
    return `<path pathLength="1" d="${piece}"/>`
  })
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${pieces.join('')}</svg>`
}

const pointsOf = (path: string) =>
  [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }))

/** Where a line is cut: under its label, as a part of its length. */
function cutOf(line: (typeof page.map.lines)[number]) {
  const points = pointsOf(line.path)
  // The three joints are cut below each other.
  const x = Math.max(
    ...page.map.lines
      .filter((l) => l === line || (l.label === line.label && l.from === line.from))
      .map((l) => l.labelAt.x),
  )
  let total = 0
  let at = 0
  let y = points[0]!.y
  points.slice(1).forEach((p, i) => {
    const from = points[i]!
    const length = Math.hypot(p.x - from.x, p.y - from.y)
    if (p.y === from.y && x >= Math.min(p.x, from.x) && x <= Math.max(p.x, from.x)) {
      at = total + Math.abs(x - from.x)
      y = p.y
    }
    total += length
  })
  return { x, y, part: at / total, total }
}

const nameOf = (id: string) => page.map.stations.find((s) => s.id === id)!.name

export function mapDrawing(): string {
  const lines = page.map.lines.map((line, i) => {
    const { x, y, part, total } = cutOf(line)
    const gap = 26 / total
    const label = line.label.replace('Plugged in', 'plugged in')
    return `<g data-cut="${i}" class="${line.signal}" role="button" tabindex="0" aria-pressed="false" aria-label="Cut the line from ${nameOf(line.from)} to ${nameOf(line.to)}">
      <path class="reach" d="${line.path}"/>
      <path class="wire" data-dot="4" d="${line.path}"/>
      <path class="ends" pathLength="1" d="${line.path}" stroke-dasharray="${(part - gap / 2).toFixed(3)} ${gap.toFixed(3)} 2"/>
      <text class="wire-name" x="${x}" y="${y - 13}">${label}</text>
      <g class="handle" transform="translate(${x} ${y})"><circle r="8"/><path d="M-3 -3L3 3M3 -3L-3 3"/></g>
    </g>`
  })
  const stations = page.map.stations.map((s) => {
    const name =
      s.text === 'right'
        ? `<text x="${s.x + 20}" y="${s.y + 4.5}">${s.name}</text>`
        : `<text x="${s.x}" y="${s.y - s.height / 2 - 11}" text-anchor="middle">${s.name}</text>`
    return `<rect x="${s.x - 10}" y="${s.y - s.height / 2}" width="20" height="${s.height}" rx="10"/>${name}`
  })
  const uno = page.map.stations.find((s) => s.id === 'uno-1')!
  return `<div class="map-box" tabindex="0" role="group" aria-label="Live map of the robot arm">
    <svg viewBox="28 38 520 204">${lines.join('')}<g class="map-stations">${stations.join('')}
      <text class="map-uno" x="${uno.x}" y="${uno.y + uno.height / 2 + 18}" text-anchor="middle"></text></g></svg>
  </div>`
}
