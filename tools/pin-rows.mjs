// Writes where the legs and pins of the parts are, read from their 3D models. Run it after a model
// changed or was added: node tools/pin-rows.mjs
//   packages/parts/src/legPins.json     legs of everything that plugs into a breadboard (metres)
//   apps/desktop/src/services/bodySizes.json  how wide and deep those are (mm)
//   apps/desktop/src/services/pinRows.json  all pins of those and of boards with two rows, for the Breadboard view (mm)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'

const src = new URL('../packages/parts/src/', import.meta.url)
const folders = (dir) => readdirSync(dir).filter((n) => statSync(new URL(n, dir)).isDirectory())
/** Modules without legs whose pins sit on the module itself, not at the end of a cable. */
const FLAT = new Set(['buck_lm2596', 'l298n', 'lcd_1602_i2c', 'lcd_2004_i2c', 'neopixel_matrix_8x8'])
const legs = {}
const sizes = {}

const multiply = (a, b) =>
  Array.from({ length: 16 }, (_, i) => {
    const [c, r] = [i >> 2, i & 3]
    return [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + r] * b[c * 4 + k], 0)
  })
const matrixOf = ({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) =>
  matrix ?? [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    ...t, 1,
  ]

/** Width and depth of a model from above, in millimetres. */
function sizeOf(gltf) {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  const walk = (index, parent) => {
    const node = gltf.nodes[index]
    const m = multiply(parent, matrixOf(node))
    for (const p of gltf.meshes?.[node.mesh]?.primitives ?? []) {
      const { min, max } = gltf.accessors[p.attributes.POSITION]
      for (let i = 0; i < 8; i++) {
        const v = [0, 1, 2].map((k) => ((i >> k) & 1 ? max : min)[k])
        const at = (r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r]
        box[0] = Math.min(box[0], at(0))
        box[1] = Math.min(box[1], at(2))
        box[2] = Math.max(box[2], at(0))
        box[3] = Math.max(box[3], at(2))
      }
    }
    for (const c of node.children ?? []) walk(c, m)
  }
  for (const n of gltf.scenes[gltf.scene ?? 0].nodes) walk(n, matrixOf({}))
  // The body stays centred on the origin, as it is drawn.
  return [0, 1].map((k) => Math.round(Math.max(-box[k], box[k + 2]) * 2e4) / 10)
}
const rows = {}
for (const group of folders(src).sort()) {
  const dir = new URL(`${group}/`, src)
  for (const id of folders(dir).sort()) {
    let glb, manifest
    try {
      glb = readFileSync(new URL(`${id}/model.glb`, dir))
      manifest = JSON.parse(readFileSync(new URL(`${id}/part.json`, dir), 'utf8'))
    } catch {
      continue
    }
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'))
    const at = new Map(
      (json.nodes ?? [])
        .filter((n) => n.name?.startsWith('pin_'))
        .map((n) => [n.name.slice(4), n.translation ?? [0, 0, 0]]),
    )
    const pins = manifest.pins.flatMap((p) => (at.has(p.id) ? [[p.id, ...at.get(p.id)]] : []))

    // Shields and HATs go on their board; the breakout is the one made for a breadboard.
    const plugs = group !== 'shields' || id === 'hat_gpio_breakout'
    const down = pins.filter(([, , y]) => y <= -0.002)
    if (plugs && down.length > 0 && !id.startsWith('breadboard_')) {
      if (group !== 'shields') sizes[id] = sizeOf(json)
      legs[id] = down.map(([pin, x, y, z]) => [pin, ...[x, y, z].map((v) => Math.round(v * 1e5) / 1e5)])
    }

    const row = Math.max(...pins.map(([, , , z]) => Math.abs(z)))
    const twoRows =
      group === 'boards' && pins.length >= 8 && pins.every(([, , , z]) => Math.abs(Math.abs(z) - row) <= 0.0003)
    if (FLAT.has(id)) sizes[id] = sizeOf(json)
    if (!legs[id] && !twoRows && !FLAT.has(id)) continue
    rows[id] = Object.fromEntries(
      pins.map(([pin, x, , z]) => [pin, [x, z].map((v) => Math.round(v * 1e5) / 100)]),
    )
  }
}
const lines = (o) =>
  `{\n${Object.entries(o)
    .map(([id, v]) => `  ${JSON.stringify(id)}: ${JSON.stringify(v)}`)
    .join(',\n')}\n}\n`
writeFileSync(new URL('legPins.json', src), lines(legs))
for (const [name, data] of Object.entries({ pinRows: rows, bodySizes: sizes })) {
  writeFileSync(new URL(`../apps/desktop/src/services/${name}.json`, import.meta.url), lines(data))
}
console.log(`${Object.keys(legs).length} parts with legs, ${Object.keys(rows).length} in the Breadboard view`)
