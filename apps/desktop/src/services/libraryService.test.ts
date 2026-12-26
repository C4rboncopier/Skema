import { describe, expect, it } from 'vitest'
import {
  addIncludes,
  boardArchitecture,
  looksLikeRepository,
  madeForBoard,
  missingHeader,
  searchWordsForHeader,
} from './libraryService'

describe('libraries', () => {
  it('puts the include below the others, once', () => {
    const sketch = '// Weather\n#include <Wire.h>\n\nvoid setup() {}\n'
    const next = addIncludes(sketch, ['DHT.h'])
    expect(next).toBe('// Weather\n#include <Wire.h>\n#include <DHT.h>\n\nvoid setup() {}\n')
    expect(addIncludes(next, ['DHT.h', 'Wire.h'])).toBe(next)
    expect(addIncludes('void setup() {}', ['Servo.h'])).toBe(
      '#include <Servo.h>\n\nvoid setup() {}',
    )
  })

  it('finds the missing header in both compilers’ words', () => {
    expect(missingHeader('fatal error: Adafruit_BME280.h: No such file or directory')).toBe(
      'Adafruit_BME280.h',
    )
    expect(missingHeader("'U8g2lib.h' file not found")).toBe('U8g2lib.h')
    expect(missingHeader("'x' was not declared in this scope")).toBeNull()
    expect(searchWordsForHeader('Adafruit_BME280.h')).toBe('Adafruit BME280')
  })

  it('knows which boards a library is made for', () => {
    expect(boardArchitecture('uno')).toBe('avr')
    expect(boardArchitecture('esp32_devkit_v1')).toBe('esp32')
    expect(boardArchitecture('esp8266_nodemcu')).toBe('esp8266')
    expect(boardArchitecture('pico')).toBe('rp2040')
    expect(boardArchitecture('pi5')).toBeNull()
    expect(madeForBoard({ architectures: ['*'] }, 'avr')).toBe(true)
    expect(madeForBoard({ architectures: [] }, 'avr')).toBe(true)
    expect(madeForBoard({ architectures: ['esp32', 'esp8266'] }, 'avr')).toBe(false)
  })

  it('tells a repository address from words', () => {
    expect(looksLikeRepository('https://github.com/olikraus/U8g2_Arduino')).toBe(true)
    expect(looksLikeRepository('github.com/olikraus/U8g2_Arduino')).toBe(true)
    expect(looksLikeRepository('github display')).toBe(false)
  })
})
