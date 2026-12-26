export interface Change<T> {
  readonly t: bigint
  readonly value: T
}

/** What each thing was, over time. Only changes are kept, so a quiet run costs next to nothing. */
export class ChangeLog<T> {
  readonly #limit: number
  readonly #series = new Map<string, Change<T>[]>()

  constructor(limitPerKey = 20_000) {
    this.#limit = limitPerKey
  }

  push(key: string, t: bigint, value: T): void {
    const list = this.#series.get(key)
    if (!list) {
      this.#series.set(key, [{ t, value }])
      return
    }
    if (list[list.length - 1]!.value === value) return
    list.push({ t, value })
    if (list.length > this.#limit) list.splice(0, Math.ceil(this.#limit / 4))
  }

  changes(key: string): readonly Change<T>[] {
    return this.#series.get(key) ?? []
  }

  /** The changes inside a time window, with the one before it that gives the starting value. */
  within(key: string, from: bigint, to: bigint): readonly Change<T>[] {
    const list = this.#series.get(key) ?? []
    return list.slice(Math.max(0, this.#after(list, from) - 1), this.#after(list, to))
  }

  keys(): string[] {
    return [...this.#series.keys()]
  }

  /** The value at a moment; undefined before the first one that is known. */
  at(key: string, t: bigint): T | undefined {
    const list = this.#series.get(key)
    return list?.[this.#after(list, t) - 1]?.value
  }

  /** Index of the first change after a moment. */
  #after(list: readonly Change<T>[], t: bigint): number {
    let low = 0
    let high = list.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (list[mid]!.t <= t) low = mid + 1
      else high = mid
    }
    return low
  }

  clear(): void {
    this.#series.clear()
  }
}
