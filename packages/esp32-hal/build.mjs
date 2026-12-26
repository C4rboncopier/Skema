#!/usr/bin/env node
// Compiles an Arduino sketch against the Skema ESP32 HAL into a WebAssembly module (ADR-046).
//
//   node packages/esp32-hal/build.mjs <sketch.ino> -o <out.wasm> [--board <board>] [--cc "<compiler command>"]
//
// `--board` is one of HAL_BOARDS below (default `esp32`).
//
// The compiler is a clang that targets wasm32-wasi with a WASI sysroot. By default this runs
// `zig c++` (Zig bundles clang, wasm-ld and wasi-libc): the Zig bundled with the desktop app
// (`apps/desktop/src-tauri/resources/zig`, filled by `npm run prefetch:toolchains`) when present,
// otherwise `zig` from PATH. SKEMA_ZIG may name a zig executable (the path may contain spaces);
// SKEMA_WASM_CXX or --cc (split on spaces) selects another compiler, e.g. wasi-sdk's
// `clang++ --sysroot=<wasi-sysroot>`. The desktop app runs the same steps in Rust
// (`apps/desktop/src-tauri/src/commands/esp32_hal.rs`); keep the two in step.
// SPDX-License-Identifier: GPL-3.0-only
import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HAL = dirname(fileURLToPath(import.meta.url))
const BUNDLED_ZIG = join(
  HAL,
  '..',
  '..',
  'apps',
  'desktop',
  'src-tauri',
  'resources',
  'zig',
  process.platform === 'win32' ? 'zig.exe' : 'zig',
)

const BUNDLED_LIBRARIES = join(
  HAL,
  '..',
  '..',
  'apps',
  'desktop',
  'src-tauri',
  'resources',
  'arduino-libraries',
)

/** What each board is built with: what Skema's headers look at, then what the real cores define. */
export const HAL_BOARDS = {
  esp32: ['ESP32=1', 'ARDUINO_ARCH_ESP32=1'],
  'esp32-c3': ['SKEMA_ESP32C3=1', 'ESP32=1', 'ARDUINO_ARCH_ESP32=1', 'CONFIG_IDF_TARGET_ESP32C3=1'],
  'esp32-s3': ['SKEMA_ESP32S3=1', 'ESP32=1', 'ARDUINO_ARCH_ESP32=1', 'CONFIG_IDF_TARGET_ESP32S3=1'],
  esp8266: ['SKEMA_ESP8266=1', 'ESP8266=1', 'ARDUINO_ARCH_ESP8266=1'],
  // KENDRYTE_K210 makes the NeoPixel library hand over its bytes instead of writing to registers.
  'uno-r4-minima': [
    ...['SKEMA_UNO_R4=1', 'SKEMA_UNO_R4_MINIMA=1', 'ARDUINO_UNOR4_MINIMA=1'],
    ...['ARDUINO_ARCH_RENESAS=1', 'ARDUINO_ARCH_RENESAS_UNO=1', 'KENDRYTE_K210=1'],
  ],
  'uno-r4-wifi': [
    ...['SKEMA_UNO_R4=1', 'SKEMA_UNO_R4_WIFI=1', 'ARDUINO_UNOR4_WIFI=1'],
    ...['ARDUINO_ARCH_RENESAS=1', 'ARDUINO_ARCH_RENESAS_UNO=1', 'KENDRYTE_K210=1'],
  ],
}

/** The compiler as `[executable, ...leading args]`. */
export function resolveCompiler(cc) {
  const custom = cc ?? process.env.SKEMA_WASM_CXX
  if (custom) return custom.split(' ').filter(Boolean)
  if (process.env.SKEMA_ZIG) return [process.env.SKEMA_ZIG, 'c++']
  if (existsSync(BUNDLED_ZIG)) return [BUNDLED_ZIG, 'c++']
  return ['zig', 'c++']
}

/**
 * Arduino's builder adds prototypes for functions defined in the sketch so they can be used
 * before their definition. This does the same for top-level definitions that start at column 0.
 */
export function addPrototypes(source) {
  const prototypes = []
  const re =
    /^((?:static\s+|inline\s+)*(?:unsigned\s+|signed\s+|const\s+)*[A-Za-z_][\w:<>]*(?:\s*[*&]+\s*|\s+))([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/gm
  for (const m of source.matchAll(re)) {
    const [, type, name, params] = m
    if (['if', 'for', 'while', 'switch', 'return', 'else'].includes(name)) continue
    if (/^\s*(?:class|struct|enum|namespace|typedef|template)\b/.test(type)) continue
    if (name === 'setup' || name === 'loop') continue
    prototypes.push(`${type.trim()} ${name}(${params.replace(/=[^,)]*/g, '').trim()});`)
  }
  // Insert after the last #include so user types from headers are known.
  const lines = source.split('\n')
  let lastInclude = -1
  lines.forEach((line, i) => {
    if (/^\s*#\s*include\b/.test(line)) lastInclude = i
  })
  const at = lastInclude + 1
  const head = lines.slice(0, at).join('\n')
  const tail = lines.slice(at).join('\n')
  return { head, prototypes, tail, tailLine: at + 1 }
}

/** Header names a source text includes (`#include <X.h>` / `"X.h"`), without directories. */
function includedHeaders(text) {
  return [...text.matchAll(/^\s*#\s*include\s*[<"]([^>"]+)[>"]/gm)].map((m) => basename(m[1]))
}

/**
 * Bundled Arduino libraries (`apps/desktop/src-tauri/resources/arduino-libraries`) a sketch uses:
 * the libraries that own a header the sketch includes, then the ones their sources include, as
 * Arduino's builder finds them. Returns the include dirs and the `.cpp` files to compile (the top
 * level of each library's `src`, or of the library when it has no `src`), but only the `X.cpp`
 * whose `X.h` was reached (the SPI TFT base class next to Adafruit GFX is never included by the
 * SSD1306, so it is not built), except for WHOLE_LIBRARIES. Mirrors
 * `collect_libraries` in esp32_hal.rs; keep the two in step.
 */
/**
 * Headers the HAL guest provides itself (`include/`). A bundled library with the same header (the
 * PubSubClient vendored for the Uno's Ethernet shield, ADR-092) must not replace it: the HAL's
 * version talks to the virtual network. A sketch that includes `Ethernet.h` does get the vendored
 * PubSubClient, which talks over the shield. Keep in step with `HAL_PROVIDED_HEADERS` in esp32_hal.rs.
 */
export const HAL_PROVIDED_HEADERS = new Set(['PubSubClient.h', 'Servo.h', 'ESP32Servo.h'])

/**
 * Bundled libraries that are built whole, by the header that brings them in: their sources are not
 * named after the headers a sketch reaches. Keep in step with `WHOLE_LIBRARIES` in esp32_hal.rs.
 */
export const WHOLE_LIBRARIES = new Set(['Ethernet.h', 'ArduinoGraphics.h'])

/** Every source of a library: the whole `src` folder, or the top folder with its `utility`. */
function allSources(inc) {
  const whole = basename(inc) === 'src'
  return readdirSync(inc, { withFileTypes: true }).flatMap((e) => {
    const path = join(inc, e.name)
    if (e.isDirectory()) return whole || e.name === 'utility' ? allSources(path) : []
    return /\.(c|cpp)$/.test(e.name) ? [path] : []
  })
}

export function collectLibraries(source, librariesDir) {
  if (!librariesDir || !existsSync(librariesDir)) return { includeDirs: [], sources: [] }
  const byHeader = new Map()
  const files = (dir) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => e.name)
      .sort()
  for (const lib of readdirSync(librariesDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()) {
    const root = join(librariesDir, lib)
    if (!existsSync(join(root, 'library.properties'))) continue
    const inc = existsSync(join(root, 'src')) ? join(root, 'src') : root
    for (const f of files(inc)) if (/\.(h|hpp)$/i.test(f) && !byHeader.has(f)) byHeader.set(f, inc)
  }
  const seen = new Set()
  const used = new Set()
  const sources = new Set()
  const queue = includedHeaders(source)
  const provided = new Set(HAL_PROVIDED_HEADERS)
  if (queue.includes('Ethernet.h')) provided.delete('PubSubClient.h')
  while (queue.length > 0) {
    const header = queue.pop()
    const inc = byHeader.get(header)
    if (!inc || seen.has(header) || provided.has(header)) continue
    seen.add(header)
    used.add(inc)
    // The header and the .cpp of the same name are what the sketch reaches through this include.
    const stem = header.replace(/\.(h|hpp)$/i, '')
    const cpp = join(inc, `${stem}.cpp`)
    for (const file of [join(inc, header), cpp]) {
      if (existsSync(file)) queue.push(...includedHeaders(readFileSync(file, 'utf8')))
    }
    if (existsSync(cpp)) sources.add(cpp)
    if (WHOLE_LIBRARIES.has(header)) for (const file of allSources(inc)) sources.add(file)
  }
  const includeDirs = [...used].sort()
  return { includeDirs, sources: [...sources].sort() }
}

/**
 * @param {string} sketchPath
 * @param {string} outPath
 * @param {string} [cc] compiler command (see resolveCompiler)
 * @param {{ halDir?: string, libraries?: string, board?: keyof typeof HAL_BOARDS, env?: NodeJS.ProcessEnv, stdio?: import('node:child_process').StdioOptions }} [options]
 *   `halDir`: a copy of this package's `include` + `src` (e.g. the bundled resource copy)
 */
export function buildSketch(sketchPath, outPath, cc, options = {}) {
  const halDir = options.halDir ?? HAL
  const source = readFileSync(sketchPath, 'utf8')
  const name = basename(sketchPath)
  const { head, prototypes, tail, tailLine } = addPrototypes(source)
  const work = mkdtempSync(join(tmpdir(), 'skema-hal-'))
  try {
    const cpp = join(work, 'sketch.cpp')
    writeFileSync(
      cpp,
      [
        '#include <Arduino.h>',
        `#line 1 "${name}"`,
        head,
        ...prototypes,
        `#line ${tailLine} "${name}"`,
        tail,
      ].join('\n'),
    )
    const libs = collectLibraries(source, options.libraries ?? BUNDLED_LIBRARIES)
    const command = resolveCompiler(cc)
    const zig = basename(command[0]).startsWith('zig')
    const args = [
      ...command.slice(1),
      zig ? '-target' : '--target=wasm32-wasi',
      ...(zig ? ['wasm32-wasi'] : []),
      '-mexec-model=reactor',
      '-Os',
      // No -std: clang's own default is gnu++17, and the C files of a library refuse a C++ one.
      '-fno-exceptions',
      '-fno-rtti',
      '-Wall',
      '-Wno-unused-function',
      ...HAL_BOARDS[options.board ?? 'esp32'].map((d) => `-D${d}`),
      '-DARDUINO=10819',
      '-I',
      join(halDir, 'include'),
      ...libs.includeDirs.flatMap((dir) => ['-I', dir]),
      join(halDir, 'src', 'skema_hal.cpp'),
      ...libs.sources,
      cpp,
      '-Wl,--strip-all',
      '-o',
      outPath,
    ]
    mkdirSync(dirname(resolve(outPath)), { recursive: true })
    execFileSync(command[0], args, { stdio: options.stdio ?? 'inherit', env: options.env })
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const sketch = args.find(
    (a, i) => !a.startsWith('-') && !['-o', '--cc', '--board'].includes(args[i - 1]),
  )
  const out = args[args.indexOf('-o') + 1]
  const cc = args.includes('--cc') ? args[args.indexOf('--cc') + 1] : undefined
  const board = args.includes('--board') ? args[args.indexOf('--board') + 1] : 'esp32'
  if (!sketch || !out || args.indexOf('-o') < 0 || !(board in HAL_BOARDS)) {
    console.error(
      'usage: node build.mjs <sketch.ino> -o <out.wasm> [--board <board>] [--cc "<compiler>"]',
    )
    process.exit(2)
  }
  buildSketch(sketch, out, cc, { board })
}
