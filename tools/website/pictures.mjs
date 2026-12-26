// The part pictures of the web page, made smaller from the ones in the app.
//   node tools/website/pictures.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { shelf } = JSON.parse(readFileSync(`${root}apps/website/src/data/page.json`, 'utf8'))
const parts = `${root}packages/parts/src`
for (const { id } of shelf) {
  const folder = readdirSync(parts).find((kind) => existsSync(`${parts}/${kind}/${id}/thumbnail.png`))
  const { size } = await sharp(await sharp(`${parts}/${folder}/${id}/thumbnail.png`).trim().toBuffer())
    .resize(320, 280, { fit: 'inside' })
    .webp({ quality: 82 })
    .toFile(`${root}apps/website/public/parts/${id}.webp`)
  console.log(id, Math.round(size / 1024), 'KB')
}
