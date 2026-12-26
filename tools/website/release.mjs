// Writes the version, size and checksum of the built Windows installer for the web page.
//   node tools/website/release.mjs          keeps the download open or closed as it is
//   node tools/website/release.mjs open     opens it. Only when anyone can get the source too (GPL).
//   node tools/website/release.mjs closed
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const out = `${root}apps/website/src/data/release.json`
const { version } = JSON.parse(readFileSync(`${root}apps/desktop/package.json`, 'utf8'))
const file = `Skema_${version}_x64-setup.exe`
const installer = readFileSync(`${root}apps/desktop/src-tauri/target/release/bundle/nsis/${file}`)
const how = process.argv[2]
const open = how ? how === 'open' : JSON.parse(readFileSync(out, 'utf8')).open
const release = {
  version,
  file,
  bytes: installer.length,
  sha256: createHash('sha256').update(installer).digest('hex'),
  open,
}
writeFileSync(out, `${JSON.stringify(release, null, 2)}\n`)
console.log(release)
