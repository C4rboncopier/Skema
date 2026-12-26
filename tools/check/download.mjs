// Downloads the installer from the page, like a visitor, and compares it with the one that was built.
//   node tools/check/download.mjs <address of the page>
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const page = process.argv[2]
const release = JSON.parse(readFileSync(new URL('../../apps/website/src/data/release.json', import.meta.url), 'utf8'))
const html = await fetch(page).then((r) => r.text())
const link = /data-download href="([^"]+)"/.exec(html)?.[1]
if (!link) throw new Error('The download button is closed')
const address = new URL(link, page)
const wrong = []
const same = (what, got, want) => got === want || wrong.push(`${what}: ${got}, not ${want}`)

const head = await fetch(address, { method: 'HEAD' })
same('size', Number(head.headers.get('content-length')), release.bytes)
same('name', /filename="?([^";]+)/.exec(head.headers.get('content-disposition') ?? '')?.[1], release.file)

const whole = await fetch(address)
const hash = createHash('sha256')
let bytes = 0
for await (const part of whole.body) {
  hash.update(part)
  bytes += part.length
}
same('status', whole.status, 200)
same('bytes', bytes, release.bytes)
same('SHA-256', hash.digest('hex'), release.sha256)

// The last 1000 bytes, as after a download that broke off.
const rest = await fetch(address, { headers: { Range: `bytes=${release.bytes - 1000}-`, 'If-Range': whole.headers.get('etag') } })
same('status of the rest', rest.status, 206)
same('bytes of the rest', (await rest.arrayBuffer()).byteLength, 1000)

console.log(wrong.length ? `FAIL ${wrong.join('; ')}` : `ok   ${address} ${bytes} bytes`)
process.exitCode = wrong.length ? 1 : 0
