import { describe, expect, it } from 'vitest'
import { ChangeLog } from './recorder'

describe('ChangeLog', () => {
  it('stores a value only when it changes and answers for any moment', () => {
    const log = new ChangeLog<string>()
    log.push('led', 0n, 'Off')
    log.push('led', 5n, 'Off')
    log.push('led', 10n, 'On')
    expect(log.changes('led')).toHaveLength(2)
    expect(log.at('led', 9n)).toBe('Off')
    expect(log.at('led', 10n)).toBe('On')
    expect(log.at('led', 999n)).toBe('On')
    expect(log.at('other', 5n)).toBeUndefined()
  })

  it('gives a time window with the value it starts with', () => {
    const log = new ChangeLog<number>()
    for (let i = 1; i <= 5; i++) log.push('a', BigInt(i * 10), i)
    expect(log.within('a', 25n, 40n).map((c) => c.value)).toEqual([2, 3, 4])
    expect(log.within('a', 0n, 5n)).toEqual([])
    expect(log.within('b', 0n, 5n)).toEqual([])
  })

  it('knows nothing before the first change', () => {
    const log = new ChangeLog<string>()
    log.push('led', 10n, 'On')
    expect(log.at('led', 9n)).toBeUndefined()
  })

  it('drops the oldest changes past its limit', () => {
    const log = new ChangeLog<number>(4)
    for (let i = 0; i < 10; i++) log.push('a', BigInt(i), i)
    expect(log.changes('a').length).toBeLessThanOrEqual(4)
    expect(log.at('a', 9n)).toBe(9)
    expect(log.at('a', 0n)).toBeUndefined()
  })
})
