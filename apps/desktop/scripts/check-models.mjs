// Stops a build whose 3D models or part pictures are still Git LFS placeholders: the app would
// open, but every part would be broken.
import { closeSync, openSync, readdirSync, readSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MARK = 'version https://git-lfs'

/** @param {string} dir @returns {string[]} */
export function findPlaceholders(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && /\.(glb|png)$/.test(f.name))
    .map((f) => join(f.parentPath, f.name))
    .filter((path) => {
      const head = Buffer.alloc(MARK.length)
      const file = openSync(path, 'r')
      readSync(file, head, 0, MARK.length, 0)
      closeSync(file)
      return head.toString('latin1') === MARK
    })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = findPlaceholders(
    fileURLToPath(new URL('../../../packages/parts/src', import.meta.url)),
  )
  if (missing.length > 0) {
    console.error(
      `${missing.length} 3D models or pictures are not downloaded, for example ${missing[0]}.\nRun "git lfs pull", then build again.`,
    )
    process.exit(1)
  }
}
