import { describe, expect, it } from 'vitest'
import { DrawPacer, IDLE_DRAW_MS, WAKE_MS } from './drawPacer'

const drawsOver = (pacer: DrawPacer, from: number, to: number) => {
  let draws = 0
  for (let t = from; t < to; t += 1000 / 60) if (pacer.shouldDraw(t)) draws++
  return draws
}

describe('DrawPacer', () => {
  it('draws every frame after a change, then a few times per second', () => {
    const pacer = new DrawPacer()
    pacer.wake(1000)
    expect(drawsOver(pacer, 1000, 1000 + WAKE_MS)).toBeGreaterThanOrEqual((WAKE_MS / 1000) * 59)
    const idle = drawsOver(pacer, 5000, 7000)
    expect(idle).toBeGreaterThan(4)
    expect(idle).toBeLessThanOrEqual(Math.ceil(2000 / IDLE_DRAW_MS))
  })

  it('a later wake is never shortened by an earlier one', () => {
    const pacer = new DrawPacer()
    pacer.wake(1000, 2000)
    pacer.wake(1100, 10)
    expect(pacer.shouldDraw(2900)).toBe(true)
    expect(pacer.shouldDraw(2901)).toBe(true)
  })
})
