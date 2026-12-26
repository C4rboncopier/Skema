import { describe, expect, it } from 'vitest'
import { visualText } from './values'

describe('visualText', () => {
  it('says what a part is doing in a word or two', () => {
    expect(visualText({ kind: 'led', brightness: 0 })).toBe('Off')
    expect(visualText({ kind: 'led', brightness: 1 })).toBe('On')
    expect(visualText({ kind: 'led', brightness: 0.4 })).toBe('40%')
    expect(visualText({ kind: 'servo', angleDeg: 89.6 })).toBe('90°')
    expect(visualText({ kind: 'relay', energized: true, activeContact: 'NO' })).toBe('On')
    expect(visualText({ kind: 'buzzer', active: true, frequencyHz: 440, volume: 1 })).toBe('440 Hz')
    expect(visualText({ kind: 'buzzer', active: false, frequencyHz: 440, volume: 0 })).toBe(
      'Silent',
    )
    expect(visualText({ kind: 'motor', speed: 0.5, rpm: 4200.4, volts: 3, currentA: 0.1 })).toBe(
      '4,200 rpm',
    )
    expect(visualText({ kind: 'script', status: 'stopped', reason: 'x' })).toBe('Script stopped')
    expect(visualText(undefined)).toBe('')
  })
})
