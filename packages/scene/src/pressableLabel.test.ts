import { describe, expect, it } from 'vitest'
import { pressableLabel } from './pressableLabel'

describe('pressableLabel', () => {
  it('names the keys of the LCD keypad shield in plain words', () => {
    const name = (key: string) => pressableLabel('shield_lcd_keypad', 'LCD keypad shield', key)
    expect(['SELECT', 'LEFT', 'UP', 'DOWN', 'RIGHT'].map(name)).toEqual([
      'Select',
      'Left',
      'Up',
      'Down',
      'Right',
    ])
    expect(name('RST')).toBe('Reset (restarts the board)')
  })

  it('names keypad and remote keys as printed', () => {
    expect(pressableLabel('keypad_4x4', 'Keypad', '#')).toBe('Key #')
    expect(pressableLabel('ir_remote_21', 'Remote', 'CH+')).toBe('Key CH+')
  })

  it('uses the name of a part that is one button', () => {
    expect(pressableLabel('button_6x6', 'Door bell', null)).toBe(
      'Press Door bell. Shift+click holds it down',
    )
  })
})
