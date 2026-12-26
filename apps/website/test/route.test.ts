import { describe, expect, it } from 'vitest'
import { beside, progressAt, route } from '../src/route'

const stops = [
  { x: 100, y: 40 },
  { x: 100, y: 1200 },
  { x: 720, y: 2600, crossAt: 2300 },
  { x: 150, y: 3400, crossAt: 3100 },
  { x: 190, y: 4000, crossAt: 3700 },
]

describe('the line down the page', () => {
  it('meets every station and only bends at 45 degrees', () => {
    const points = route(stops)
    for (const s of stops) expect(points).toContainEqual({ x: s.x, y: s.y })
    points.slice(1).forEach((p, i) => {
      const [dx, dy] = [Math.abs(p.x - points[i]!.x), p.y - points[i]!.y]
      expect(dy).toBeGreaterThanOrEqual(0)
      expect(dx === 0 || dy === 0 || Math.abs(dx - dy) < 1e-9, `${dx}, ${dy}`).toBe(true)
    })
  })

  it('keeps two lines the same distance apart through the bends', () => {
    const points = route(stops)
    const side = beside(points, 6)
    points.slice(1).forEach((p, i) => {
      const a = points[i]!
      const length = Math.hypot(p.x - a.x, p.y - a.y)
      if (length === 0) return
      const q = side[i + 1]!
      const away = ((p.x - a.x) * (q.y - a.y) - (p.y - a.y) * (q.x - a.x)) / length
      expect(away).toBeCloseTo(6, 6)
    })
  })

  it('is drawn a little further with every step down, without a jump', () => {
    const points = route(stops)
    const at = progressAt(points)
    let last = 0
    for (let y = 0; y <= 4000; y += 10) {
      const now = at(y)
      expect(now).toBeGreaterThanOrEqual(last)
      expect(now - last).toBeLessThan(0.02)
      last = now
    }
    expect(at(40)).toBe(0)
    expect(at(4000)).toBeCloseTo(1, 9)
  })
})
