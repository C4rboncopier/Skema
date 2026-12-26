import { isScrewed } from '@skema/parts/mounting'
import type { PartInstance, PinRef, ProjectDocument } from '@skema/project-format'
import { isBreadboardPartId, type BreadboardPinContact } from '@skema/scene'
import { signalOfPins } from '@/services/map/signals'
import { signalNets } from '@/services/map/systemMap'
import { WIFI_ROUTER_PART_ID } from '@/services/networkFormat'
import { getCatalogPart, getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { formatPropertyNumber } from '@/services/propertyUnits'
import { getProjectBreadboardContacts, WIRE_COLOR_SWATCHES } from '@/services/wireService'

export interface ShoppingRow {
  readonly partId: string | null
  readonly name: string
  /** Value or colour that matters when buying it. */
  readonly detail: string
  readonly quantity: number
}

export interface BuildStep {
  /** Wire id, or part id for a part to place. */
  readonly id: string
  readonly kind: 'place' | 'signal' | 'ground' | 'power'
  readonly text: string
  readonly partId?: string
  readonly wireId?: string
  readonly color?: string
}

export interface BuildGuide {
  readonly shopping: readonly ShoppingRow[]
  readonly steps: readonly BuildStep[]
}

type Project = Pick<ProjectDocument, 'name' | 'parts' | 'wires'>

/** What decides which one to buy. */
const VALUES: Readonly<Record<string, string>> = { resistance: 'Ω', capacitance: 'F' }

function detailOf(part: PartInstance): string {
  const properties = { ...getCatalogPart(part.partId)?.properties, ...part.properties }
  for (const [key, unit] of Object.entries(VALUES)) {
    const value = properties[key]
    if (typeof value === 'number' && !/^pot_/.test(part.partId)) {
      return formatPropertyNumber(value, { unit })
    }
  }
  const color = properties.color
  if (typeof color === 'string' && /^[a-z ]+$/i.test(color)) {
    return color[0]!.toUpperCase() + color.slice(1)
  }
  return ''
}

/** `GND_2` is just GND on the real board. */
const plainPin = (pinId: string) => pinId.replace(/^((?:GND|5V|3V3|VIN|AGND)\w*?)_\d+$/, '$1')

/** Where a wire end goes, as printed on the real thing. */
function endName(ref: PinRef, parts: ReadonlyMap<string, PartInstance>): string {
  const part = parts.get(ref.partInstanceId)
  if (!part) return ref.pinId
  if (!isBreadboardPartId(part.partId)) return `${part.name} ${plainPin(ref.pinId)}`
  return `${part.name} ${holeName(ref.pinId)}`
}

function holeName(holeId: string): string {
  const rail = /^(top|bottom)_(pos|neg)_(\d+)$/.exec(holeId)
  if (!rail) return holeId
  return `${rail[1] === 'top' ? 'back' : 'front'} ${rail[2] === 'pos' ? '+' : '−'} rail, hole ${rail[3]}`
}

function placement(
  part: PartInstance,
  contacts: readonly BreadboardPinContact[],
  parts: ReadonlyMap<string, PartInstance>,
): string {
  if (part.partId === WIFI_ROUTER_PART_ID) {
    const ssid = part.properties.ssid ?? getCatalogPart(part.partId)?.properties.ssid
    return `${part.name}: use your own router, or change its name in the code (now “${String(ssid)}”)`
  }
  const board = part.mount && parts.get(part.mount.hostId)
  if (board) {
    const how = part.mount!.ribbon
      ? 'connect its ribbon cable to'
      : isScrewed(getEffectiveManifestCatalog().get(part.partId)?.mount)
        ? 'screw it onto'
        : 'plug it onto'
    return `${part.name}: ${how} ${board.name}`
  }
  if (contacts.length === 0) return `${part.name}: lay it on the table`
  const host = parts.get(contacts[0]!.to.partInstanceId)
  if (host && !isBreadboardPartId(host.partId)) return `${part.name}: plug it onto ${host.name}`
  const seats = contacts.map((c) => ({ pin: c.from.pinId, hole: holeName(c.to.pinId) }))
  if (seats.length > 6) {
    const [a, b] = [seats[0]!, seats[seats.length - 1]!]
    return `${part.name}: pin ${plainPin(a.pin)} in ${a.hole}, pin ${plainPin(b.pin)} in ${b.hole}`
  }
  const words: Record<string, string> = /^(led_|cap_elec)/.test(part.partId)
    ? { anode: 'long leg', cathode: 'short leg', positive: 'long leg', negative: 'short leg' }
    : { anode: 'plain end', cathode: 'striped end', positive: '+ leg', negative: '− leg' }
  if (seats.length === 2 && seats.every((s) => /^[12]$/.test(s.pin))) {
    return `${part.name}: one leg in ${seats[0]!.hole}, the other in ${seats[1]!.hole}`
  }
  return `${part.name}: ${seats.map((s) => `${words[s.pin] ?? plainPin(s.pin)} in ${s.hole}`).join(', ')}`
}

const colorName = (hex: string) =>
  WIRE_COLOR_SWATCHES.find((s) => s.hex === hex.toLowerCase())?.label.split(',')[0] ?? 'Any'

/** What to buy, and how to put it together: parts first, power last. */
export function buildGuide(project: Project): BuildGuide {
  const catalog = getEffectiveManifestCatalog()
  const parts = new Map(project.parts.map((p) => [p.id, p]))

  const rows = new Map<string, { -readonly [K in keyof ShoppingRow]: ShoppingRow[K] }>()
  for (const part of project.parts) {
    const detail = detailOf(part)
    const key = `${part.partId}|${detail}`
    const row = rows.get(key)
    if (row) row.quantity++
    else {
      const name = getCatalogPart(part.partId)?.name ?? part.partId
      rows.set(key, { partId: part.partId, name, detail, quantity: 1 })
    }
  }
  const rank = ['boards', 'shields', 'prototyping']
  const rankOf = (id: string | null) => {
    const at = rank.indexOf(catalog.get(id ?? '')?.category ?? '')
    return at < 0 ? rank.length : at
  }
  const shopping: ShoppingRow[] = [...rows.values()].sort(
    (a, b) => rankOf(a.partId) - rankOf(b.partId) || a.name.localeCompare(b.name),
  )
  if (project.wires.length > 0) {
    shopping.push({ partId: null, name: 'Jumper wire', detail: '', quantity: project.wires.length })
  }

  const contacts = new Map<string, BreadboardPinContact[]>()
  for (const c of getProjectBreadboardContacts(project.parts)) {
    const list = contacts.get(c.from.partInstanceId)
    if (list) list.push(c)
    else contacts.set(c.from.partInstanceId, [c])
  }
  const place = project.parts
    .filter((p) => !isBreadboardPartId(p.partId))
    .sort((a, b) => rankOf(a.partId) - rankOf(b.partId))
    .map((p): BuildStep => ({
      id: p.id,
      kind: 'place',
      partId: p.id,
      text: placement(p, contacts.get(p.id) ?? [], parts),
    }))

  const kindOf = new Map<string, BuildStep['kind']>()
  for (const net of signalNets(project, catalog, parts)) {
    const signal = net.rail ?? signalOfPins(net.pins, parts, catalog)
    for (const id of net.wireIds) {
      kindOf.set(id, signal === 'power' || signal === 'ground' ? signal : 'signal')
    }
  }
  const order: readonly BuildStep['kind'][] = ['signal', 'ground', 'power']
  const wires = project.wires
    .map((w): BuildStep => ({
      id: w.id,
      kind: kindOf.get(w.id) ?? 'signal',
      wireId: w.id,
      color: colorName(w.color),
      text: `${endName(w.from, parts)} to ${endName(w.to, parts)}`,
    }))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
  return { shopping, steps: [...place, ...wires] }
}

function csvCell(value: string | number): string {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const text = String(value).replace(/^[=+\-@]/, "'$&")
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function guideCsv(project: Project): string {
  const { shopping, steps } = buildGuide(project)
  const lines = [
    ['Part', 'Value', 'Quantity'],
    ...shopping.map((r) => [r.name, r.detail, r.quantity]),
    [],
    ['Step', 'Do this', 'Wire colour'],
    ...steps.map((s, i) => [i + 1, s.text, s.color ?? '']),
  ]
  return `\uFEFF${lines.map((l) => l.map(csvCell).join(',')).join('\r\n')}\r\n`
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export const STEP_GROUPS: readonly { readonly kind: BuildStep['kind']; readonly title: string }[] =
  [
    { kind: 'place', title: 'Place the parts' },
    { kind: 'signal', title: 'Connect the signals' },
    { kind: 'ground', title: 'Connect ground' },
    { kind: 'power', title: 'Connect power last, with the board unplugged' },
  ]

/** A page to print and tick off at the workbench. */
export function guidePage(project: Project): string {
  const { shopping, steps } = buildGuide(project)
  const title = escapeHtml(project.name)
  const rows = shopping
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.name)}</td><td>${escapeHtml(r.detail)}</td><td>${r.quantity}</td></tr>`,
    )
    .join('')
  const groups = STEP_GROUPS.map((g) => {
    const list = steps.filter((s) => s.kind === g.kind)
    if (list.length === 0) return ''
    const items = list
      .map((s) => {
        const wire = s.color ? ` <small>${escapeHtml(s.color)} wire</small>` : ''
        return `<li>${escapeHtml(s.text)}${wire}</li>`
      })
      .join('')
    return `<h2>${g.title}</h2><ul>${items}</ul>`
  }).join('')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}: build it</title><style>
body{font:15px/1.5 system-ui,sans-serif;max-width:44rem;margin:2rem auto;padding:0 1rem;color:#171a26}
h1{font-size:1.6rem;margin:0 0 1rem}h2{font-size:1.1rem;margin:1.6rem 0 .5rem;break-after:avoid}
table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:.3rem .5rem .3rem 0;border-bottom:1px solid #ccc}
td:last-child,th:last-child{text-align:right}ul{list-style:none;padding:0;margin:0}
li{padding:.3rem 0 .3rem 1.7rem;position:relative;break-inside:avoid}
li:before{content:"";position:absolute;left:0;top:.55rem;width:.85rem;height:.85rem;border:1.5px solid #171a26}
small{color:#5a6075}</style></head><body><h1>${title}</h1>
<h2>What you need</h2><table><tr><th>Part</th><th>Value</th><th>Quantity</th></tr>${rows}</table>
${groups}</body></html>
`
}
