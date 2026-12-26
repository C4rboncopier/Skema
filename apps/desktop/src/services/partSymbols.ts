/**
 * How parts look from above in the Breadboard view: a list of plain shapes per part, in millimetres
 * around the middle of the part, drawn for the way its legs go. One place for every part, so a new
 * part of a known kind needs no drawing of its own.
 */
import type { PartManifest } from '@skema/parts'
import type { Part2DLayout, Pin2DLayout } from './breadboard2dLayout'

export interface Shape {
  readonly tag: 'rect' | 'circle' | 'path' | 'text'
  readonly at: Readonly<Record<string, string | number>>
  readonly text?: string
  /** A lever of a DIP switch that can be flipped in a run. */
  readonly lever?: number
}

export interface PartSymbol {
  /** Size of the body, without its legs. */
  readonly width: number
  readonly height: number
  readonly shapes: readonly Shape[]
}

/** What a part shows during a run. */
export interface SymbolState {
  readonly pressed?: boolean
  /** 0 to 1. */
  readonly turn?: number
  readonly switchedTo?: 0 | 1
  readonly levers?: readonly boolean[]
  /** Colour and strength of its light. */
  readonly glow?: { readonly color: string; readonly level: number }
  /** The lit pieces of a part with several lamps, 0 to 1. */
  readonly lamps?: Readonly<Record<string, number>>
  /** The light on the board itself. */
  readonly boardLight?: boolean
}

const LEG = '#a9b0be'
const DARK = '#22262f'
const EDGE = '#4a5160'
const PRINT = '#e8eaf0'
const ACTIVE = 'var(--skema-selection)'

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  more: Record<string, string | number> = {},
): Shape => ({ tag: 'rect', at: { x, y, width, height, fill, ...more } })
const circle = (
  cx: number,
  cy: number,
  r: number,
  fill: string,
  more: Record<string, string | number> = {},
): Shape => ({ tag: 'circle', at: { cx, cy, r, fill, ...more } })
const path = (d: string, more: Record<string, string | number>): Shape => ({
  tag: 'path',
  at: { d, fill: 'none', ...more },
})

/** Rough width of a letter for a font size of 1. */
const LETTER = 0.58
/** Letters smaller than this can't be read on a printed page. */
const SMALLEST_MM = 1.15

/** Letters as big as fit in `width` mm. */
export const fitText = (text: string, width: number, largest: number) =>
  Math.min(largest, width / (LETTER * Math.max(1, text.length)))

/** Print on a part: left out when it would have to be too small to read. */
function print(text: string, x: number, y: number, width: number, largest: number, fill = PRINT) {
  const size = fitText(text, width, largest)
  if (!text || size < SMALLEST_MM) return []
  const shape: Shape = {
    tag: 'text',
    at: {
      x,
      y: y + size * 0.35,
      'font-size': Math.round(size * 100) / 100,
      'text-anchor': 'middle',
      'font-weight': 600,
      fill,
    },
    text,
  }
  return [shape]
}

/** A name on one line, or on two when that makes it easier to read. */
function printName(
  text: string,
  x: number,
  y: number,
  width: number,
  height: number,
  largest: number,
) {
  const words = text.split(' ')
  const one = Math.min(fitText(text, width, largest), height * 0.8)
  let best = { size: one, lines: [text] }
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')]
    const size = Math.min(...lines.map((l) => fitText(l, width, largest)), height * 0.4)
    if (size > best.size * 1.15) best = { size, lines }
  }
  const { size, lines } = best
  return lines.flatMap((line, i) =>
    print(line, x, y + size * 1.2 * (i - (lines.length - 1) / 2), width + 0.1, size, '#ffffff'),
  )
}

const spanOf = (pins: readonly Pin2DLayout[], axis: 'lx' | 'ly') =>
  pins.length === 0 ? 0 : 2 * Math.max(...pins.map((p) => Math.abs(p[axis])))

/** Wire legs from the middle line of the part to its holes. */
const legs = (pins: readonly Pin2DLayout[]) =>
  path(pins.map((p) => `M 0 0 L ${p.lx} 0 L ${p.lx} ${p.ly}`).join(' '), {
    stroke: LEG,
    'stroke-width': 0.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  })

export function ohms(value: number): string {
  const short = (v: number) => `${Math.round(v * 100) / 100}`
  if (value >= 1e6) return `${short(value / 1e6)}M`
  if (value >= 1e3) return `${short(value / 1e3)}k`
  return `${short(value)}Ω`
}

export function farads(value: number): string {
  const short = (v: number) => `${Math.round(v * 100) / 100}`
  if (value >= 1e-6) return `${short(value * 1e6)}µF`
  if (value >= 1e-9) return `${short(value * 1e9)}nF`
  return `${short(value * 1e12)}pF`
}

/** What is printed on a part: its type number or value, never a whole sentence. */
export function marking(layout: Part2DLayout, manifest: PartManifest | undefined): string {
  const props = { ...manifest?.properties, ...layout.part.properties }
  if (layout.partId === 'resistor') {
    return ohms(typeof props.resistance === 'number' ? props.resistance : 1000)
  }
  const own = /(\d+(?:\.\d+)?)\s?([pnµu])F/.exec(manifest?.name ?? '')
  if (own) return `${own[1]}${own[2] === 'u' ? 'µ' : own[2]}F`
  if (typeof props.capacitance === 'number') return farads(props.capacitance)
  if (typeof props.marking === 'string') return props.marking
  const code = /\b(?=[\w-]*\d)[A-Z0-9][A-Z0-9-]{3,}\b/.exec(manifest?.name ?? '')
  return code?.[0] ?? /_([a-z]+\d+\w*)$/.exec(layout.partId)?.[1]?.toUpperCase() ?? ''
}

/** LEDs with two legs. */
export const LED_RADII_MM: Readonly<Record<string, number>> = {
  led_3mm: 1.9,
  led_5mm: 2.7,
  led_10mm: 5.2,
}
const CAP_RADII_MM: Readonly<Record<string, number>> = {
  cap_elec_100uf: 3.4,
  cap_elec_220uf: 4,
  cap_elec_470uf: 4,
  cap_elec_1000uf: 5,
}

const isDip = (id: string) => id.startsWith('ic_')

/** What is printed for a pin: its short name. */
export const pinText = (pin: { pinId: string; label: string }) =>
  pin.pinId.length <= 5 ? pin.pinId : pin.label.replace(/ \([A-Z0-9]+\)$/, '')

const pinPrint = (pin: Pin2DLayout) =>
  pin.type === 'power' ? '#ffb9b3' : pin.type === 'gnd' ? '#b3bdd1' : PRINT

/** The label of a pin, level or upright, starting `gap` mm from the pin. */
export function pinLabel(pin: Pin2DLayout, away: 1 | -1, level: boolean): Shape {
  const size = level ? 2 : 1.6
  const y = pin.ly + away * (level ? 2.6 : 1.7)
  return {
    tag: 'text',
    at: {
      ...(level
        ? { x: pin.lx, y: y + size * 0.35, 'text-anchor': 'middle' }
        : {
            x: 0,
            y: size * 0.35,
            'text-anchor': away > 0 ? 'end' : 'start',
            transform: `translate(${pin.lx} ${y}) rotate(-90)`,
          }),
      'font-size': size,
      fill: pinPrint(pin),
    },
    text: pinText(pin),
  }
}

/** The name of a pin at the left or right end of a module, on the inside. */
function pinLabelBeside(pin: Pin2DLayout): Shape {
  const away = pin.lx > 0 ? -1 : 1
  return {
    tag: 'text',
    at: {
      x: pin.lx + away * 1.6,
      y: pin.ly + 0.56,
      'text-anchor': away > 0 ? 'start' : 'end',
      'font-size': 1.6,
      fill: pinPrint(pin),
    },
    text: pinText(pin),
  }
}

const labelLength = (pins: readonly Pin2DLayout[]) =>
  Math.max(0, ...pins.map((p) => pinText(p).length)) * 1.6 * LETTER

/** A board or module: its body, the names of its pins, and its own name where there is room. */
function moduleSymbol(
  layout: Part2DLayout,
  manifest: PartManifest | undefined,
  state: SymbolState,
): PartSymbol {
  const { widthMm: width, heightMm: height, pins, part, partId } = layout
  const color = boardColour(partId, manifest?.category)
  const card = layout.style === 'card'
  const shapes: Shape[] = [
    rect(-width / 2, -height / 2, width, height, color, {
      rx: 1.6,
      stroke: '#00000040',
      'stroke-width': 0.35,
    }),
  ]
  if (/^(uno|mega2560)/.test(partId)) {
    shapes.push(
      rect(-width / 2 - 2, -17, 12, 11, '#c5ccd9', { rx: 0.8 }),
      rect(-width / 2 - 1, 10, 13, 8.5, '#20242e', { rx: 0.8 }),
      circle(-10, -14, 0.9, state.boardLight ? '#ffc24d' : '#0b4152'),
    )
  }
  const columns = [...new Set(pins.map((p) => p.lx))].map((x) => pins.filter((p) => p.lx === x))
  if (
    !card &&
    partId !== 'psu_mb102' &&
    columns.length === 2 &&
    columns.every((c) => c.length > 2)
  ) {
    // Pins at the left and right end: names on the inside, its own name between them.
    const [a, b] = [columns[0]!, columns[1]!].sort((m, n) => m[0]!.lx - n[0]!.lx) as [
      Pin2DLayout[],
      Pin2DLayout[],
    ]
    const near = a[0]!.lx + 2.4 + labelLength(a)
    const far = b[0]!.lx - 2.4 - labelLength(b)
    shapes.push(...pins.map(pinLabelBeside))
    shapes.push(...printName(part.name, (near + far) / 2, 0, far - near - 1.6, height - 1, 3.4))
    return { width, height, shapes }
  }
  if (partId === 'psu_mb102' && !card) {
    shapes.push(
      rect(width / 2 - 14, -12.5, 14, 9, '#1b1e26', { rx: 0.6 }),
      rect(width / 2 - 14, 1.5, 14, 13, '#c5ccd9', { rx: 0.6 }),
      ...printName(part.name, -5.5, 0, 15, 12, 2),
      ...pins.filter((p) => p.lx < 0).map(pinLabelBeside),
    )
    return { width, height, shapes }
  }
  if (
    pins.length > 1 &&
    !card &&
    spanOf(pins, 'lx') > 0 &&
    pins.every((p) => Math.abs(p.lx - pins[0]!.lx) < 0.1)
  ) {
    // One column of pins at the end of a module: names next to the pins, its own name beside them.
    const x = pins[0]!.lx
    const away = x > 0 ? -1 : 1
    shapes.push(...pins.map(pinLabelBeside))
    const near = x + away * (2.4 + labelLength(pins))
    const far = (away * width) / 2
    const room = Math.abs(far - near) - 1.6
    shapes.push(...printName(part.name, (near + far) / 2, 0, room, height - 1, 3))
    return { width, height, shapes }
  }
  // Free height between the pin rows (or beside the only one) and what the labels take of it.
  const top = pins.filter((p) => p.ly < -0.5)
  const bottom = pins.filter((p) => p.ly > 0.5)
  const middle = pins.filter((p) => Math.abs(p.ly) <= 0.5)
  let from = -height / 2 + 0.8
  let to = height / 2 - 0.8
  const straight = (row: readonly Pin2DLayout[]) =>
    row.every((p) => Math.abs(p.ly - row[0]!.ly) < 0.1)
  const takeRow = (row: readonly Pin2DLayout[], away: 1 | -1) => {
    if (row.length === 0) return
    const y = row[0]!.ly
    const edge = away > 0 ? to : from
    const room = card ? 5.2 : straight(row) ? 2.2 + labelLength(row) : Number.POSITIVE_INFINITY
    const fits = Math.abs(edge - y) >= room
    if (fits) for (const pin of row) shapes.push(pinLabel(pin, away, card))
    const next = y + away * (fits ? room : 1.4)
    if (away > 0) from = Math.max(from, next)
    else to = Math.min(to, next)
  }
  takeRow(top, 1)
  takeRow(bottom, -1)
  takeRow(middle, 1)
  shapes.push(...printName(part.name, 0, (from + to) / 2, width - 2.4, to - from, card ? 3 : 3.4))
  return { width, height, shapes }
}

/** The size of a part with a drawing of its own, legs included. */
export function drawnSize(
  layout: Part2DLayout,
  manifest: PartManifest | undefined,
): Pick<Part2DLayout, 'widthMm' | 'heightMm'> | undefined {
  const symbol = drawnPart(layout, manifest, {})
  if (!symbol) return undefined
  return {
    widthMm: Math.max(symbol.width, spanOf(layout.pins, 'lx') + 1.2),
    heightMm: Math.max(symbol.height, spanOf(layout.pins, 'ly') + 1.2),
  }
}

export const partSymbol = (
  layout: Part2DLayout,
  manifest: PartManifest | undefined,
  state: SymbolState = {},
): PartSymbol => drawnPart(layout, manifest, state) ?? moduleSymbol(layout, manifest, state)

/** `null` for boards and modules, which are drawn with labelled pins. */
function drawnPart(
  layout: Part2DLayout,
  manifest: PartManifest | undefined,
  state: SymbolState,
): PartSymbol | null {
  const { partId, pins } = layout
  const wide = spanOf(pins, 'lx')
  const label = marking(layout, manifest)
  const glow = state.glow && state.glow.level > 0.01 ? state.glow : undefined
  const halo = (r: number): Shape[] =>
    glow
      ? [
          circle(0, 0, r + 1.6 + glow.level * 3, glow.color, {
            'fill-opacity': 0.14 + glow.level * 0.24,
          }),
        ]
      : []

  const ledRadius = LED_RADII_MM[partId]
  if (ledRadius !== undefined) {
    const r = ledRadius
    const color = state.glow?.color ?? '#d01f19'
    const cathode = pins.find((p) => p.pinId === 'cathode')?.lx ?? -1.27
    const flat = Math.sign(cathode) * r * 0.86
    const half = Math.sqrt(r * r - flat * flat)
    return {
      width: Math.max(wide, 2 * r),
      height: 2 * r,
      shapes: [
        ...halo(r),
        legs(pins),
        path(`M ${flat} ${-half} A ${r} ${r} 0 1 ${flat > 0 ? 0 : 1} ${flat} ${half} Z`, {
          fill: color,
          stroke: '#00000055',
          'stroke-width': 0.3,
        }),
        circle(-r * 0.28, -r * 0.32, r * 0.32, '#ffffff', { 'fill-opacity': glow ? 0.75 : 0.35 }),
      ],
    }
  }

  if (partId.startsWith('rgb_led')) {
    return {
      width: wide,
      height: 5.4,
      shapes: [
        ...halo(2.7),
        legs(pins),
        circle(0, 0, 2.7, glow?.color ?? '#e6e9f0', { stroke: '#00000040', 'stroke-width': 0.3 }),
        circle(-0.8, -0.9, 0.85, '#ffffff', { 'fill-opacity': 0.7 }),
      ],
    }
  }

  if (partId === 'resistor') {
    return {
      width: 6.6,
      height: 2.5,
      shapes: [
        legs(pins),
        rect(-3.3, -1.25, 6.6, 2.5, '#e3c79c', { rx: 1.1 }),
        ...print(label, 0, 0, 5.4, 1.7, '#33261a'),
      ],
    }
  }

  if (/^(diode|zener)/.test(partId)) {
    const glass = partId !== 'diode_1n4007' && partId !== 'diode_1n5819'
    const width = Math.min(6, wide - 2)
    const cathode = Math.sign(pins.find((p) => p.pinId === 'cathode')?.lx ?? 1)
    return {
      width,
      height: 2.4,
      shapes: [
        legs(pins),
        rect(-width / 2, -1.2, width, 2.4, glass ? '#c9622f' : DARK, { rx: 0.5 }),
        rect(cathode * (width / 2 - 1.05) - 0.35, -1.2, 0.7, 2.4, glass ? DARK : '#cfd4de'),
      ],
    }
  }

  if (partId.startsWith('cap_elec')) {
    const r = CAP_RADII_MM[partId] ?? 2.7
    const minus = Math.sign(pins.find((p) => p.pinId === 'negative')?.lx ?? -1)
    const x = minus * r * 0.72
    const half = Math.sqrt(r * r - x * x)
    return {
      width: Math.max(wide, 2 * r),
      height: 2 * r,
      shapes: [
        legs(pins),
        circle(0, 0, r, '#2c3a63', { stroke: '#18203a', 'stroke-width': 0.35 }),
        path(`M ${x} ${-half} A ${r} ${r} 0 0 ${minus > 0 ? 1 : 0} ${x} ${half} Z`, {
          fill: '#b9c1d4',
        }),
        ...print(label, -minus * r * 0.16, 0, r * 1.5, 1.9),
      ],
    }
  }

  if (partId === 'fuse_500ma' || partId === 'inductor_100uh' || partId === 'reed_switch') {
    const width = wide - 3
    const looks = {
      fuse_500ma: [
        rect(-width / 2, -1.6, width, 3.2, '#dfe9ee', {
          rx: 0.5,
          stroke: '#8b93a5',
          'stroke-width': 0.25,
        }),
        path(`M ${-width / 2} 0 H ${width / 2}`, { stroke: '#7c8496', 'stroke-width': 0.35 }),
        rect(-width / 2, -1.7, 2.4, 3.4, '#b9c1cf', { rx: 0.4 }),
        rect(width / 2 - 2.4, -1.7, 2.4, 3.4, '#b9c1cf', { rx: 0.4 }),
      ],
      inductor_100uh: [
        rect(-width / 2, -1.8, width, 3.6, '#3f7d54', { rx: 1.4 }),
        ...print('100µH', 0, 0, width - 1.4, 1.8),
      ],
      reed_switch: [
        rect(-width / 2, -1.1, width, 2.2, '#bfe0d2', {
          rx: 1.1,
          stroke: '#6f9c8a',
          'stroke-width': 0.25,
        }),
        path(`M ${-width / 2} 0.25 H 1 M ${width / 2} -0.25 H -1`, {
          stroke: '#7c8496',
          'stroke-width': 0.45,
        }),
      ],
    }[partId]
    return { width, height: 3.6, shapes: [legs(pins), ...looks] }
  }

  if (partId === 'thermistor_ntc') {
    return {
      width: 4.6,
      height: 4.6,
      shapes: [
        legs(pins),
        circle(0, 0, 2.3, '#3b4a3f', { stroke: '#1f2922', 'stroke-width': 0.3 }),
        ...print('NTC', 0, 0, 3.6, 1.7),
      ],
    }
  }

  if (partId === 'battery_cr2032') {
    return {
      width: 23.2,
      height: 23.2,
      shapes: [
        circle(0, 0, 11.6, '#22262f', { stroke: EDGE, 'stroke-width': 0.4 }),
        circle(0, 0, 10, '#cfd4de', { stroke: '#8b93a5', 'stroke-width': 0.35 }),
        ...print('CR2032', 0, 0, 11, 2.6, '#4a5160'),
        ...pins.flatMap((p) =>
          print(p.pinId === 'positive' ? '+' : '−', p.lx * 0.78, p.ly, 3, 3, '#22262f'),
        ),
      ],
    }
  }

  if (partId === 'dc_jack') {
    return {
      width: 14.5,
      height: 10,
      shapes: [
        rect(-7.25, -4.5, 14.5, 9, DARK, { rx: 0.6, stroke: EDGE, 'stroke-width': 0.3 }),
        rect(-7.25, -5, 3.4, 10, '#2f3542', { rx: 0.5 }),
        path('M -3 0 H 0', { stroke: LEG, 'stroke-width': 1 }),
      ],
    }
  }

  if (partId === 'tilt_sw520d') {
    return {
      width: 5.2,
      height: 5.2,
      shapes: [
        legs(pins),
        circle(0, 0, 2.6, '#c9a24a', { stroke: '#8d6c23', 'stroke-width': 0.3 }),
        circle(0, 0, 1.7, '#e0bf6e'),
      ],
    }
  }

  if (partId === 'led_bar_10') {
    const width = wide + 2.5
    return {
      width,
      height: 10.1,
      shapes: [
        rect(-width / 2, -5.05, width, 10.1, '#e4e7ee', {
          rx: 0.5,
          stroke: '#9aa2b3',
          'stroke-width': 0.3,
        }),
        ...Array.from({ length: 10 }, (_, i) => {
          const level = state.lamps?.[`bar${i + 1}`] ?? 0
          return rect(
            (i - 4.5) * 2.54 - 0.8,
            -2.6,
            1.6,
            5.2,
            level > 0.01 ? '#ff4136' : '#7d2a26',
            {
              rx: 0.2,
              'fill-opacity': level > 0.01 ? 0.55 + 0.45 * level : 1,
            },
          )
        }),
      ],
    }
  }

  if (partId.startsWith('cap_')) {
    return {
      width: 5.4,
      height: 2.6,
      shapes: [
        legs(pins),
        rect(-2.9, -1.3, 5.8, 2.6, '#d58a35', { rx: 1.3 }),
        ...print(label, 0, 0, 4.8, 1.5, '#3b2208'),
      ],
    }
  }

  if (partId === 'ldr') {
    return {
      width: 5.2,
      height: 5.2,
      shapes: [
        legs(pins),
        circle(0, 0, 2.6, '#ead9b8', { stroke: '#b39a6b', 'stroke-width': 0.3 }),
        path('M -1.6 -1.1 H 1.5 V -0.35 H -1.5 V 0.4 H 1.5 V 1.15 H -1.6', {
          stroke: '#b4532a',
          'stroke-width': 0.4,
          'stroke-linejoin': 'round',
        }),
      ],
    }
  }

  // Three legs in a row: a rounded TO-92, or a TO-220 with its metal back.
  const row = pins.length === 3 && pins.every((p) => Math.abs(p.ly - pins[0]!.ly) < 0.1)
  if (row && (manifest?.category === 'basic' || partId.startsWith('regulator'))) {
    if (/^(tip|mosfet|regulator)/.test(partId)) {
      return {
        width: 10,
        height: 4.4,
        shapes: [
          legs(pins),
          rect(-5, -2.2, 10, 1.3, '#aab1bf', { rx: 0.3 }),
          rect(-5, -1.1, 10, 3.3, DARK, { rx: 0.4, stroke: EDGE, 'stroke-width': 0.25 }),
          ...print(label, 0, 0.55, 9, 1.8),
        ],
      }
    }
    return to92(label, pins)
  }
  if (row && /^(lm35|tmp36|ds18b20|hall_)/.test(partId)) return to92(label, pins)

  if (partId.startsWith('buzzer')) {
    const plus = 3.81 * Math.sign(pins.find((p) => p.pinId === 'positive')?.lx ?? 1)
    return {
      width: 12,
      height: 12,
      shapes: [
        legs(pins),
        circle(0, 0, 6, DARK, { stroke: EDGE, 'stroke-width': 0.4 }),
        circle(0, 0, 1.1, '#07080b'),
        path(`M ${plus} -2.9 v 1.6 m -0.8 -0.8 h 1.6`, { stroke: PRINT, 'stroke-width': 0.35 }),
      ],
    }
  }

  if (partId.startsWith('button_')) {
    const big = partId === 'button_12x12'
    const s = big ? 5 : 3.2
    return {
      width: 2 * s,
      height: 2 * s,
      shapes: [
        path(pins.map((p) => `M ${Math.sign(p.lx) * 2} ${p.ly} H ${p.lx}`).join(' '), {
          stroke: LEG,
          'stroke-width': 0.9,
          'stroke-linecap': 'round',
        }),
        rect(-s, -s, 2 * s, 2 * s, '#3a404d', { rx: 0.7 }),
        circle(0, 0, big ? 3.4 : 1.9, state.pressed ? ACTIVE : big ? '#3f74d8' : '#0f1117', {
          stroke: '#ffffff40',
          'stroke-width': 0.3,
          'data-press': '',
        }),
      ],
    }
  }

  if (partId === 'pot_slide_10k') {
    const knob = ((state.turn ?? 0.5) - 0.5) * 30
    return {
      width: 45,
      height: 9,
      shapes: [
        legs(pins),
        rect(-22.5, -4.5, 45, 9, '#b9c1cf', { rx: 0.6, stroke: '#8b93a5', 'stroke-width': 0.3 }),
        rect(-18, -0.8, 36, 1.6, '#1b1e26', { rx: 0.8 }),
        rect(knob - 2.5, -3.4, 5, 6.8, '#2b303b', { rx: 0.6 }),
        path(`M ${knob} -2.6 V 2.6`, { stroke: '#ffffff', 'stroke-width': 0.5 }),
      ],
    }
  }

  if (partId.startsWith('pot_')) {
    const angle = ((state.turn ?? 0.5) - 0.5) * 270
    const trimmer = partId.startsWith('pot_trimmer')
    return {
      width: 10,
      height: 10,
      shapes: [
        trimmer
          ? rect(-4.6, -4.6, 9.2, 9.2, '#2f62c4', { rx: 0.7 })
          : circle(0, 0, 5, '#cfd4de', { stroke: '#8b93a5', 'stroke-width': 0.35 }),
        circle(0, 0, 3.1, trimmer ? '#e8c46a' : '#2b303b'),
        path('M 0 -0.6 V -2.7', {
          stroke: trimmer ? '#5b4412' : '#ffffff',
          'stroke-width': 0.7,
          'stroke-linecap': 'round',
          transform: `rotate(${angle})`,
        }),
      ],
    }
  }

  if (/^switch_(slide|toggle)/.test(partId)) {
    const width = wide + 3.6
    const at = (state.switchedTo ?? 0) === 0 ? -1 : 1
    return {
      width,
      height: 4.6,
      shapes: [
        rect(-width / 2, -2.3, width, 4.6, '#3a404d', { rx: 0.7 }),
        rect(-width / 2 + 0.9, -1.2, width - 1.8, 2.4, '#14171d', { rx: 1.2 }),
        rect(at * (width / 4 - 0.45) - 1.6, -1, 3.2, 2, at > 0 ? ACTIVE : '#cfd4de', { rx: 1 }),
      ],
    }
  }

  if (partId.startsWith('dip_switch_')) {
    const count = pins.length / 2
    const levers = state.levers ?? []
    const width = count * 2.54 + 0.4
    return {
      width,
      height: 6.4,
      shapes: [
        ics(pins),
        rect(-width / 2, -3.2, width, 6.4, '#c23b34', { rx: 0.5 }),
        ...Array.from({ length: count }, (_, i): Shape[] => {
          const x = (i - (count - 1) / 2) * 2.54
          return [
            { ...rect(x - 0.75, -2, 1.5, 4, '#4c1310', { rx: 0.3 }), lever: i },
            {
              ...rect(x - 0.6, levers[i] ? -1.85 : 0.15, 1.2, 1.7, '#f4f5f8', { rx: 0.2 }),
              lever: i,
            },
          ]
        }).flat(),
      ],
    }
  }

  if (isDip(partId)) {
    const width = wide + 2.2
    return {
      width,
      height: 5.8,
      shapes: [
        ics(pins),
        rect(-width / 2, -2.9, width, 5.8, DARK, { rx: 0.45, stroke: EDGE, 'stroke-width': 0.2 }),
        path(`M ${-width / 2} -0.9 A 0.9 0.9 0 0 1 ${-width / 2} 0.9 Z`, { fill: '#0a0b0f' }),
        circle(-width / 2 + 1.1, 2, 0.35, '#7c8496'),
        ...print(label, 0.4, 0, width - 4, 2.3),
      ],
    }
  }

  return null
}

function to92(label: string, pins: readonly Pin2DLayout[]): PartSymbol {
  return {
    width: 6.4,
    height: 4.2,
    shapes: [
      legs(pins),
      path('M -2.8 1.5 H 2.8 A 3.1 3.1 0 1 0 -2.8 1.5 Z', {
        fill: DARK,
        stroke: EDGE,
        'stroke-width': 0.2,
      }),
      ...print(label.replace(/A$/, ''), 0, 0.35, 5, 1.5),
    ],
  }
}

/** The short legs on both sides of a chip. */
const ics = (pins: readonly Pin2DLayout[]) =>
  path(pins.map((p) => `M ${p.lx} ${Math.sign(p.ly) * 2.4} V ${p.ly}`).join(' '), {
    stroke: LEG,
    'stroke-width': 0.8,
    'stroke-linecap': 'round',
  })

const BOARD_COLOURS: readonly (readonly [RegExp, string])[] = [
  [
    /^(uno|mega|nano|pro_mini|leonardo|d1_mini|relay_|joystick_|shield_ethernet|shield_sensor)/,
    '#12708a',
  ],
  [/^(pico|pi\d|hat_sense|soil_probe|psu_mb102|picam|lcd_|pir_|driver_uln)/, '#1d6b45'],
  [/^(esp|base_|neopixel|rain_sensor|xiao|encoder_|traffic_|laser_)/, '#262b36'],
  [/^(l298n|flame_|touch_|water_level|shield_proto|mpu)/, '#a5332f'],
  [/^(hat_motor|shield_motor)/, '#5b3f99'],
]

/** The colour of its circuit board, as on the 3D model; a dark case for anything else. */
export function boardColour(partId: string, category: string | undefined): string {
  const own = BOARD_COLOURS.find(([id]) => id.test(partId))?.[1]
  if (own) return own
  return category === 'sensors' || category === 'drivers' ? '#1f5d8c' : '#363d4c'
}
