import type { ArduinoLibrary, CompileDiagnostic } from '@skema/ui'
import { getArduinoBoardSpec } from '@/services/compilerService'

/** The word a library uses for the chip of a board, or null for a board without Arduino code. */
export function boardArchitecture(partId: string): string | null {
  const spec = getArduinoBoardSpec(partId)
  if (!spec) return null
  if (spec.fqbn.startsWith('arduino:avr')) return 'avr'
  if (spec.fqbn.startsWith('rp2040')) return 'rp2040'
  if (spec.mcu === 'uno-r4-hal') return 'renesas_uno'
  return spec.fqbn.includes('8266') ? 'esp8266' : 'esp32'
}

/** False when the library itself says it is made for other boards. */
export function madeForBoard(
  library: Pick<ArduinoLibrary, 'architectures'>,
  architecture: string | null,
): boolean {
  const list = library.architectures
  if (architecture === null || list.length === 0 || list.includes('*')) return true
  return list.includes(architecture) || (architecture === 'rp2040' && list.includes('mbed_rp2040'))
}

/** `#include` lines at the top of a sketch, below the ones it has; the ones there stay single. */
export function addIncludes(source: string, headers: readonly string[]): string {
  const has = (h: string) =>
    new RegExp(
      `^\\s*#\\s*include\\s*[<"]${h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[>"]`,
      'm',
    ).test(source)
  const lines = headers.filter((h) => !has(h)).map((h) => `#include <${h}>`)
  if (lines.length === 0) return source
  const rows = source.split('\n')
  let last = -1
  rows.forEach((row, i) => {
    if (/^\s*#\s*include\b/.test(row)) last = i
  })
  if (last >= 0) rows.splice(last + 1, 0, ...lines)
  else rows.unshift(...lines, '')
  return rows.join('\n')
}

/** `DHT.h: No such file or directory` or clang's `'DHT.h' file not found`: the missing header. */
export function missingHeader(message: string): string | null {
  const found =
    /([\w./+-]+\.(?:h|hpp)): No such file or directory/i.exec(message) ??
    /['"]([\w./+-]+\.(?:h|hpp))['"] file not found/i.exec(message)
  return found?.[1] ?? null
}

export function firstMissingHeader(diagnostics: readonly CompileDiagnostic[]): string | null {
  for (const d of diagnostics) {
    const header = missingHeader(d.message)
    if (header) return header
  }
  return null
}

/** Words to search for a header: `Adafruit_BME280.h` becomes `Adafruit BME280`. */
export function searchWordsForHeader(header: string): string {
  return header
    .split('/')
    .at(-1)!
    .replace(/\.(h|hpp)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim()
}

/** A repository address typed into the search field. */
export function looksLikeRepository(text: string): boolean {
  return /^(https:\/\/)?(www\.)?(github|gitlab|codeberg|bitbucket)\.(com|org)\/[^/\s]+\/[^/\s]+/i.test(
    text.trim(),
  )
}

export function matchesLibrary(library: ArduinoLibrary, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const text = [library.name, library.sentence, library.author, ...library.headers]
    .join(' ')
    .toLowerCase()
  return words.every((w) => text.includes(w))
}
