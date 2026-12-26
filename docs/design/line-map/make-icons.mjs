// Copies the icons the mockups use out of @lucide/vue (ISC licence) into icons.js.
import { readFileSync, writeFileSync } from 'node:fs'
const names =
  'play pause square step-forward search cable move rotate-cw hand mouse-pointer-2 code-xml wifi sparkles chevron-down plus moon sun box activity layout-dashboard sliders-horizontal undo-2 redo-2 upload terminal cpu radio maximize-2 list-tree menu x circle-check layers'.split(
    ' ',
  )
const out = {}
for (const n of names) {
  const src = readFileSync(`node_modules/@lucide/vue/dist/esm/icons/${n}.mjs`, 'utf8')
  const { node } = new Function(`return ${src.match(/const __iconData = (\{[\s\S]*?\n\});?/)[1]}`)()
  out[n] = node
    .map(
      ([t, a]) =>
        `<${t} ${Object.entries(a)
          .filter(([k]) => k !== 'key')
          .map(([k, v]) => `${k}="${v}"`)
          .join(' ')}/>`,
    )
    .join('')
}
writeFileSync('docs/design/line-map/icons.js', `window.ICONS = ${JSON.stringify(out)}\n`)
