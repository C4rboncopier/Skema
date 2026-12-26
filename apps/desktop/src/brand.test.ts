import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repo = resolve(__dirname, '../../..')
const SKIP = new Set(['node_modules', '.git', 'target', 'dist', 'gen', '.superpowers'])
/** Downloaded compilers, and what other tests compile with them while this one runs. */
const VENDORED =
  /src-tauri\/(binaries|resources\/arduino-(bundle|data))|desktop\/build\/(vitest-offline|fixture-build)/
/** The project Skema started from. Its name is split here so this file does not contain it. */
const ORIGIN = new RegExp(['ci', 'rku'].join(''), 'i')
/** Where the licence needs it: the origin statement, and authors in source files. */
const LICENCE_NOTICE = /^NOTICE\.md$/
const AUTHOR_LINE = /Copyright \(C\) \d{4}|^authors = \[/

function files(path: string): string[] {
  const full = join(repo, path)
  const info = statSync(full, { throwIfNoEntry: false })
  if (!info || VENDORED.test(path)) return []
  if (!info.isDirectory()) return [path]
  return readdirSync(full)
    .filter((name) => !SKIP.has(name))
    .flatMap((name) => files(path ? `${path}/${name}` : name))
}

describe('brand', () => {
  it('no file, compiled or not, names the project Skema started from', () => {
    const all = files('')
    expect(all.length).toBeGreaterThan(1000)
    const hits = all
      .filter((f) => !LICENCE_NOTICE.test(f) && !/\.(blend|log|tsbuildinfo)$/.test(f))
      .filter(
        (f) =>
          ORIGIN.test(f) ||
          readFileSync(join(repo, f), 'latin1')
            .split('\n')
            .some((line) => ORIGIN.test(line) && !AUTHOR_LINE.test(line)),
      )
    expect(hits).toEqual([])
  }, 30_000)

  it('screens use the colours of DESIGN.md, which follow the light and dark theme', () => {
    const palette =
      /\b(bg|text|border|ring|fill|stroke)-(red|orange|amber|yellow|green|emerald|blue|zinc|gray|slate)-\d+/
    const hits = files('apps/desktop/src/components')
      // The Pi terminal and the camera picture are dark in both themes.
      .filter((f) => f.endsWith('.vue') && !/PiTerminalPanel|CameraP/.test(f))
      .filter((f) => palette.test(readFileSync(join(repo, f), 'utf8')))
    expect(hits).toEqual([])
  })
})
