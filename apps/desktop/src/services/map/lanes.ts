import type { LivePinReading } from '@/sim/simTypes'
import type { Change } from './recorder'

/** A reading as a height between 0 and 1; null = nothing to draw. */
export function levelOf(reading: LivePinReading | null | undefined): number | null {
  if (!reading) return null
  if (reading.label === 'LOW') return 0
  const number = Number(/-?\d+(\.\d+)?/.exec(reading.label)?.[0])
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  switch (reading.tone) {
    case 'high':
      return 1
    case 'low':
      return 0
    case 'pwm':
      return clamp(number / 100)
    case 'analog':
      if (reading.label.startsWith('ADC')) return clamp(number / (number > 1023 ? 4096 : 1024))
      return clamp(number / 5)
    default:
      return null
  }
}

/** A step line of the changes inside a time window. At most a few points per pixel. */
export function lanePath(
  changes: readonly Change<number | null>[],
  from: bigint,
  to: bigint,
  width: number,
  height: number,
  /** End of what is known; nothing is drawn after it. */
  end: bigint = to,
): string {
  const span = Number(to - from)
  if (span <= 0 || changes.length === 0) return ''
  const xOf = (t: bigint) => Math.round((Number(t - from) / span) * width)
  const yOf = (v: number) => Math.round((1 - v) * height * 10) / 10

  // First change inside the window; the one before it gives the starting value.
  let low = 0
  let high = changes.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (changes[mid]!.t <= from) low = mid + 1
    else high = mid
  }
  let value = low > 0 ? changes[low - 1]!.value : null
  let path = value === null ? '' : `M0 ${yOf(value)}`

  let i = low
  while (i < changes.length && changes[i]!.t <= to) {
    const x = xOf(changes[i]!.t)
    let min = Infinity
    let max = -Infinity
    let last: number | null = null
    for (; i < changes.length && changes[i]!.t <= to && xOf(changes[i]!.t) === x; i++) {
      last = changes[i]!.value
      if (last !== null) {
        min = Math.min(min, last)
        max = Math.max(max, last)
      }
    }
    if (value !== null) {
      path += `H${x}`
      if (min < Math.min(value, last ?? value)) path += `V${yOf(min)}`
      if (max > Math.max(value, last ?? value)) path += `V${yOf(max)}`
      if (last !== null) path += `V${yOf(last)}`
    } else if (last !== null) {
      path += `M${x} ${yOf(last)}`
    }
    value = last
  }
  return value === null ? path : `${path}H${end < to ? Math.max(0, xOf(end)) : width}`
}

/** Round values between two numbers, about `count` steps apart. */
export function ticksBetween(from: number, to: number, count: number): number[] {
  const raw = (to - from) / count
  if (!(raw > 0)) return []
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw * 0.999)!
  const ticks: number[] = []
  for (let v = Math.ceil(from / step - 1e-9) * step; v <= to + step * 1e-6; v += step) {
    ticks.push(Math.round(v * 1000) / 1000 + 0)
  }
  return ticks
}
