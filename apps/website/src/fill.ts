import { createReadStream, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import arm from './data/arm.json' with { type: 'json' }
import page from './data/page.json' with { type: 'json' }
import projects from './data/projects.json' with { type: 'json' }
import release from './data/release.json' with { type: 'json' }
import vercel from '../public/vercel.json' with { type: 'json' }
import { icon, mapDrawing } from './drawings.ts'
import { manualNav, manualPages } from './manualPage.ts'
import { ALL_WELL } from './mapSays.ts'

/** Writes the facts from the app into the page while it is built, so it reads without any script. */

const root = fileURLToPath(new URL('../../../', import.meta.url))

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Colours the sketch like the app's editor: words of the language, calls, names and text. */
const paint = (line: string) =>
  escape(line).replace(
    /(&quot;.*?&quot;)|\b(void|float|int)\b|\b([A-Z][A-Z_]+)\b|\b(\d+)\b|(\w+)(?=\()/g,
    (all, text, word, name, number) =>
      `<b class="${text ? 't' : word ? 'w' : name || number ? 'n' : 'c'}">${all}</b>`,
  )

const code = arm.code.map((line, i) => `<span data-line="${i}">${paint(line)}\n</span>`).join('')

const list = page.shopping
  .map(
    (row) =>
      `<li data-part="${row.partId ?? ''}"><span class="many">${row.quantity}</span>${escape(row.name)}${icon('check')}</li>`,
  )
  .join('')

const shelf = page.shelf
  .map(
    ({ id, name }) =>
      `<li data-part="${id}"><img src="/parts/${id}.webp" alt="" loading="lazy" decoding="async" draggable="false"/><i></i>${escape(name)}</li>`,
  )
  .join('')

/** The views of the app, with what each is for. */
const VIEWS = [
  ['scene', '3D', 'Put real boards and parts in a 3D room, wire them and press Run.'],
  [
    'code',
    'Code',
    'Every board has its own editor. Arduino code is compiled on your computer, and a Raspberry Pi runs Python.',
  ],
  ['breadboard', 'Breadboard', 'The same circuit flat and lined up, ready to copy into a report.'],
  [
    'dashboard',
    'Dashboard',
    'Gauges, charts and switches talk to your boards over MQTT, like a real IoT dashboard.',
  ],
  [
    'network',
    'Network',
    'Routers, signal strength and every message, with a timeline to go back to any moment.',
  ],
  [
    'build',
    'Build guide',
    'The shopping list and the wiring, step by step, for building it on your desk.',
  ],
  ['library', 'Parts', 'Find a part, see what it looks like, and drag it into the room.'],
  [
    'room',
    'Room',
    'Change the light, the temperature or the time of day, and your sensors feel it.',
  ],
] as const

const views = VIEWS.map(
  ([id, name, says], i) =>
    `<button type="button" role="tab" aria-controls="window" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-view="${id}" data-says="${escape(says)}"><i></i>${name}</button>`,
).join('')

const both = (path: string, alt: string) =>
  ['light', 'dark']
    .map(
      (theme) =>
        `<img class="on-${theme}" src="${path}-${theme}.webp" alt="${alt}" loading="lazy" decoding="async" draggable="false" />`,
    )
    .join('')

const deck = projects
  .filter((p) => p.picture)
  .map(
    (p) =>
      `<li><figure>${both(`/projects/${p.id}`, '')}<figcaption><b>${escape(p.name)}</b><span>${escape(p.text)}</span><small>${escape(p.boards)}</small></figcaption></figure></li>`,
  )
  .join('')

export interface Release {
  readonly version: string
  readonly file: string
  readonly bytes: number
  readonly sha256: string
  /** True once anyone can get the installer, and with it the source (GPL). */
  readonly open: boolean
}

const REPOSITORY = 'https://github.com/C4rboncopier/skema'

/** The last stop. While the download is closed there is no link, only a button that says so. */
export function downloadPart(it: Release, address: string): string {
  const get = it.open
    ? `<a class="button big" data-download href="${address}">${icon('download')}Download for Windows</a>`
    : `<button class="button big desk" type="button" disabled>Download opens soon</button>`
  const after = `<div class="after" hidden>
      <h3 tabindex="-1">Your download has started</h3>
      <ol>
        <li><b>Open the file.</b> It is called ${it.file}.</li>
        <li><b>Windows may warn you.</b> The installer is not signed yet, so Windows does not know who made it. Choose More info, then Run anyway.</li>
        <li><b>Run the arm.</b> In Skema, choose New project, open Robot arm and press Run.</li>
      </ol>
      <details><summary>Check the file first</summary><p>Its SHA-256 is <code>${it.sha256}</code></p></details>
    </div>`
  return `<div class="actions"><span class="desk">${get}</span><button class="button big send" type="button" data-send>Send to my computer</button></div>
    <p class="fine">Version ${it.version}, ${Math.round(it.bytes / 1024 / 1024)} MB, for Windows 10 and 11.</p>
    ${it.open ? after : ''}`
}

const LOGO = `<svg class="logo" viewBox="196 176 632 672" aria-hidden="true" fill="none"><g stroke-width="112" stroke-linejoin="round" stroke-linecap="round"><path class="logo-red" d="M752 262H424L300 386v2l124 124h88"/><path class="logo-blue" d="M512 512h88l124 124v2L600 762H272"/></g><circle cx="512" cy="512" r="88" stroke-width="60"/></svg>`
const GITHUB_MARK = `<svg class="mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>`

/** The end of every page. */
export function footPart(it: Release): string {
  return `<div class="foot">
      <div class="foot-name">
        ${LOGO}
        <div>
          <b>Skema</b>
          <p class="foot-facts">
            <span>Build it in 3D before you buy it.</span><span>Version ${it.version}</span><span>Windows 10 and 11</span><span>Made by Gimril Lozarita</span>
          </p>
        </div>
      </div>
      <div class="actions">
        <a class="button small" href="/manual/">${icon('book')}Read the manual</a>
        <a class="button small plain" href="${REPOSITORY}">${GITHUB_MARK}GitHub</a>
      </div>
    </div>`
}

/** The licence and every credit, as one plain text. */
const credits = () => {
  const read = (path: string) => readFileSync(root + path, 'utf8').trim()
  const line = `\n\n${'='.repeat(78)}\n\n`
  return [
    read('NOTICE.md').replace(
      '[GNU General Public License, version 3 only](LICENSE)',
      'GNU General Public License, version 3 only (below)',
    ),
    `This page also uses Three.js:\n\n${read('node_modules/three/LICENSE')}`,
    `This page also uses meshoptimizer:\n\n${read('node_modules/meshoptimizer/LICENSE.md')}`,
    read('LICENSE'),
  ].join(line)
}

const INSTALLER = `${root}apps/desktop/src-tauri/target/release/bundle/nsis/${release.file}`

/** On this computer the installer comes from the build folder, to try the button before anything is online. */
const files =
  (headers: boolean) => (request: IncomingMessage, answer: ServerResponse, next: () => void) => {
    if (headers) {
      // The same as online. The first rule is the one for every page.
      for (const { key, value } of vercel.headers[0]!.headers) answer.setHeader(key, value)
    }
    if (request.url === '/credits.txt') {
      answer.setHeader('Content-Type', 'text/plain; charset=utf-8')
      return void answer.end(credits())
    }
    if (request.url !== `/local/${release.file}`) return next()
    answer.setHeader('Content-Type', 'application/octet-stream')
    answer.setHeader('Content-Disposition', `attachment; filename="${release.file}"`)
    answer.setHeader('Content-Length', statSync(INSTALLER).size)
    if (request.method === 'HEAD') return void answer.end()
    createReadStream(INSTALLER).pipe(answer)
  }

export function fill(): Plugin {
  let local = false
  return {
    name: 'skema-fill',
    configResolved: (config) => void (local = config.mode === 'here' || config.command === 'serve'),
    configureServer: (server) => void server.middlewares.use(files(false)),
    configurePreviewServer: (server) => void server.middlewares.use(files(true)),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'credits.txt', source: credits() })
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const now = local ? { ...release, open: true } : release
        const address = local
          ? `/local/${release.file}`
          : `${REPOSITORY}/releases/download/v${release.version}/${release.file}`
        const facts: Record<string, string> = {
          code,
          list,
          shelf,
          views,
          'view-says': escape(VIEWS[0][2]),
          deck,
          foot: footPart(release),
          search: icon('search'),
          'manual-nav': `<i class="nav-fill"></i>${manualNav}`,
          manual: manualPages,
          map: mapDrawing(),
          well: ALL_WELL,
          steps: String(page.steps),
          'parts-count': String(page.counts.parts),
          boards: String(page.counts.boards),
          sensors: String(page.counts.sensors),
          projects: String(page.counts.projects),
          download: downloadPart(now, address),
        }
        return html.replace(/<!--([\w-]+)-->/g, (all, name: string) => facts[name] ?? all)
      },
    },
  }
}
