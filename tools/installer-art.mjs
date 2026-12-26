// Draws the pictures of the Windows installer (apps/desktop/src-tauri/windows/setup) at five display
// scales. They are kept in the repository; run this again only after changing something here.
//   node tools/installer-art.mjs
// The two fonts beside them come from the app's own font file:
//   fonttools varLib.instancer public/fonts/HankenGrotesk-wght.ttf wght=450 (or 700)
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'apps/desktop/src-tauri/windows/setup/art')
const font = pathToFileURL(join(root, 'apps/desktop/public/fonts/HankenGrotesk-wght.ttf')).href
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

// Dark theme of DESIGN.md
const APP = '#14161f'
const PANEL = '#1c1f2b'
const RAISED = '#292d3c'
const RULE = '#303548'
const EDGE = '#737a91'
const TEXT = '#f1f2f7'
const MUTE = '#a4aabd'
const FOCUS = '#5aa2ff'
const GREEN = '#56d6a4'

const pictures = {}
const picture = (name, width, height, back, body) => (pictures[name] = { width, height, back, body })

const line = (d, colour, width = 12) =>
  `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`
const station = (x, y, r = 11) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${APP}" stroke="${TEXT}" stroke-width="${r > 14 ? 7 : 6}"/>`
const word = (x, y, text, anchor = 'middle') =>
  `<text x="${x}" y="${y}" font-size="13" font-weight="550" fill="${TEXT}" text-anchor="${anchor}">${text}</text>`

picture(
  'map',
  340,
  400,
  APP,
  [
    line('M28 214 H96 L212 330 V420', RAISED, 8),
    line('M120 -20 V24 L268 172 V230 L360 322', RAISED, 8),
    line('M92 300 V252 L180 164', RAISED, 8),
    line('M36 96 H112 L180 164 H360', '#22c7bd'),
    line('M68 334 H132 L180 286 V164', '#a78bff'),
    line('M180 164 L252 92 V-20', '#5aa2ff'),
    line('M180 286 L220 326 H360', '#ffb02e'),
    station(36, 96),
    station(252, 76),
    station(68, 334),
    station(180, 286, 13),
    station(284, 326),
    station(180, 164, 18),
    word(36, 72, 'Sensor'),
    word(274, 81, 'Wi-Fi', 'start'),
    word(208, 196, 'Board', 'start'),
    word(206, 282, 'Relay', 'start'),
    word(68, 364, 'Display'),
    word(284, 356, 'Pump'),
  ].join(''),
)

picture(
  'logo',
  48,
  48,
  APP,
  `<g transform="scale(${48 / 1024})" fill="none" stroke-linejoin="round" stroke-linecap="round" stroke-width="112">
    <rect width="1024" height="1024" rx="228" fill="${RAISED}"/>
    <path d="M752 262H424L300 386v2l124 124h88" stroke="#ff6266"/>
    <path d="M512 512h88l124 124v2L600 762H272" stroke="#5aa2ff"/>
    <circle cx="512" cy="512" r="88" fill="${RAISED}" stroke="#fff" stroke-width="60"/></g>`,
)

/** A pill button with 4 px around it for the focus ring. */
const button = (name, text, width, main) => {
  const pill = (fill, stroke) =>
    `<rect x="4.5" y="4.5" width="${width - 9}" height="37" rx="18.5" fill="${fill}" stroke="${stroke}"/>
     <text x="${width / 2}" y="28" font-size="14" font-weight="600" text-anchor="middle" fill="${main ? APP : TEXT}">${text}</text>`
  const ring = `<rect x="1" y="1" width="${width - 2}" height="44" rx="22" fill="none" stroke="${FOCUS}" stroke-width="2"/>`
  const rest = main ? pill(TEXT, TEXT) : pill(APP, EDGE)
  picture(`${name}`, width, 46, APP, rest)
  picture(`${name}-hover`, width, 46, APP, main ? pill('#d9dce6', '#d9dce6') : pill(RAISED, EDGE))
  picture(`${name}-focus`, width, 46, APP, rest + ring)
}
button('install', 'Install', 116, true)
button('update', 'Update', 116, true)
button('reinstall', 'Reinstall', 124, true)
button('open', 'Open Skema', 142, true)
button('remove', 'Remove', 116, true)
button('close', 'Close', 100, false)
button('cancel', 'Cancel', 100, false)
picture('none', 100, 46, APP, '') // a button that cannot be used yet

const change = (colour, ring = '') =>
  `<text x="32" y="19" font-size="13" font-weight="550" text-anchor="middle" fill="${colour}">Change</text>${ring}`
picture('change', 64, 28, PANEL, change('#8dbdff'))
picture('change-hover', 64, 28, PANEL, change(TEXT))
picture(
  'change-focus',
  64,
  28,
  PANEL,
  change('#8dbdff', `<rect x="1" y="1" width="62" height="26" rx="7" fill="none" stroke="${FOCUS}" stroke-width="2"/>`),
)

picture(
  'field',
  300,
  34,
  APP,
  `<rect x="0.5" y="0.5" width="299" height="33" rx="8" fill="${PANEL}" stroke="${EDGE}"/>`,
)

const box = (on) =>
  on
    ? `<rect x="3" y="3" width="18" height="18" rx="5" fill="${TEXT}"/><path d="M7.5 12.2l3 3 6-6.4" fill="none" stroke="${APP}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<rect x="3.75" y="3.75" width="16.5" height="16.5" rx="4.5" fill="${PANEL}" stroke="${EDGE}" stroke-width="1.5"/>`
const boxRing = `<rect x="0.75" y="0.75" width="22.5" height="22.5" rx="7" fill="none" stroke="${FOCUS}" stroke-width="1.5"/>`
picture('check-on', 24, 24, APP, box(true))
picture('check-on-focus', 24, 24, APP, box(true) + boxRing)
picture('check-off', 24, 24, APP, box(false))
picture('check-off-focus', 24, 24, APP, box(false) + boxRing)

const stop = (x) =>
  `<circle cx="${x}" cy="11" r="9" fill="${APP}" stroke="${TEXT}" stroke-width="4"/>`
picture('station', 22, 22, APP, stop(11))
picture('done', 292, 22, APP, line('M11 11H281', GREEN, 8) + stop(11) + stop(146) + stop(281))

/** An uncompressed 24-bit picture, the only kind Windows' own controls show. */
function bmp(rgb, width, height) {
  const stride = Math.ceil((width * 3) / 4) * 4
  const file = Buffer.alloc(54 + stride * height)
  file.write('BM')
  file.writeUInt32LE(file.length, 2)
  file.writeUInt32LE(54, 10)
  file.writeUInt32LE(40, 14)
  file.writeInt32LE(width, 18)
  file.writeInt32LE(height, 22)
  file.writeUInt16LE(1, 26)
  file.writeUInt16LE(24, 28)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 3
      const to = 54 + (height - 1 - y) * stride + x * 3
      file[to] = rgb[from + 2]
      file[to + 1] = rgb[from + 1]
      file[to + 2] = rgb[from]
    }
  return file
}

const work = mkdtempSync(join(tmpdir(), 'skema-art-'))
rmSync(out, { recursive: true, force: true })
for (const scale of [100, 125, 150, 175, 200]) {
  let top = 0
  const placed = Object.entries(pictures).map(([name, p]) => {
    const width = Math.round((p.width * scale) / 100)
    const height = Math.round((p.height * scale) / 100)
    const at = { name, top, width, height, ...{ p } }
    top += height + 4
    return at
  })
  const html = `<style>@font-face{font-family:Hanken;src:url("${font}");font-weight:100 900}
    body{margin:0;font-family:Hanken}svg{position:absolute;left:0}</style>${placed
      .map(
        ({ p, top: y, width, height }) =>
          `<svg style="top:${y}px;background:${p.back}" width="${width}" height="${height}" viewBox="0 0 ${p.width} ${p.height}" preserveAspectRatio="none">${p.body}</svg>`,
      )
      .join('')}`
  const page = join(work, `${scale}.html`)
  const shot = join(work, `${scale}.png`)
  writeFileSync(page, html)
  execFileSync(edge, [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `--user-data-dir=${join(work, 'profile')}`,
    '--virtual-time-budget=3000',
    `--window-size=800,${top + 200}`,
    `--screenshot=${shot}`,
    pathToFileURL(page).href,
  ])
  mkdirSync(join(out, String(scale)), { recursive: true })
  for (const { name, top: y, width, height } of placed) {
    const { data } = await sharp(shot)
      .extract({ left: 0, top: y, width, height })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    writeFileSync(join(out, String(scale), `${name}.bmp`), bmp(data, width, height))
  }
}
rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
console.log(`${Object.keys(pictures).length} pictures at 5 scales in ${out}`)
