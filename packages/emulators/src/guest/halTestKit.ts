import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

/* Compiles sketches for the boards on Skema's HAL inside a test. */

const BUILD_MJS = new URL('../../../esp32-hal/build.mjs', import.meta.url)

/** The app downloads Zig to %LOCALAPPDATA%/Skema/zig (Windows) or the user's data dir. */
function findZig(): { exe: string; cache?: string } | null {
  const exeName = process.platform === 'win32' ? 'zig.exe' : 'zig'
  if (process.env.SKEMA_ZIG && existsSync(process.env.SKEMA_ZIG))
    return { exe: process.env.SKEMA_ZIG }
  const roots = [
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Skema', 'zig'),
    join(homedir(), '.local', 'share', 'Skema', 'zig'),
  ].filter((r): r is string => !!r && existsSync(r))
  for (const root of roots) {
    for (const v of readdirSync(root)) {
      const exe = join(root, v, exeName)
      if (existsSync(exe)) return { exe, cache: join(root, 'cache') }
    }
  }
  try {
    execFileSync('zig', ['version'], { stdio: 'ignore' })
    return { exe: 'zig' }
  } catch {
    return null
  }
}

/** Null when this computer has no Zig: tests that compile a sketch are then skipped. */
export const zig = findZig()

/** Compiles a sketch with `build.mjs --board <board>`. */
export async function compileHal(name: string, source: string, board: string): Promise<Uint8Array> {
  const { buildSketch } = (await import(BUILD_MJS.href)) as {
    buildSketch: (s: string, o: string, cc?: string, opts?: object) => void
  }
  const work = mkdtempSync(join(tmpdir(), 'skema-hal-'))
  const ino = join(work, `${name}.ino`)
  const out = join(work, `${name}.wasm`)
  writeFileSync(ino, source)
  const env = {
    ...process.env,
    ...(zig?.cache ? { ZIG_GLOBAL_CACHE_DIR: zig.cache, ZIG_LOCAL_CACHE_DIR: zig.cache } : {}),
  }
  const saved = process.env.SKEMA_ZIG
  if (zig) process.env.SKEMA_ZIG = zig.exe
  try {
    buildSketch(ino, out, undefined, { board, env, stdio: 'pipe' })
    return new Uint8Array(readFileSync(out))
  } finally {
    if (saved === undefined) delete process.env.SKEMA_ZIG
    else process.env.SKEMA_ZIG = saved
    rmSync(work, { recursive: true, force: true })
  }
}
