/**
 * The Breadboard view as a picture for a report: an SVG file that needs nothing from the app
 * (colours and letters are inside), and the same as a PNG.
 */
import type { SvgViewBox } from './breadboard2dLayout'

const FONT_URL = '/fonts/HankenGrotesk-wght.ttf'
const FONT = "'Hanken Grotesk', 'Segoe UI', system-ui, sans-serif"

/** Puts the values of the app's colours in place of their names. */
export function fillInColours(markup: string, value: (name: string) => string): string {
  return markup.replace(/var\((--[\w-]+)\)/g, (_, name: string) => value(name).trim() || '#000000')
}

export interface PictureOptions {
  readonly box: SvgViewBox
  readonly background: string
  /** Value of a CSS variable, in the colours the picture should have. */
  readonly colour: (name: string) => string
  /** The app's font as a data URL, so the letters look the same everywhere. */
  readonly font?: string | undefined
}

export function pictureSvg(view: SVGSVGElement, options: PictureOptions): string {
  const { box } = options
  const svg = view.cloneNode(true) as SVGSVGElement
  for (const el of svg.querySelectorAll('[data-screen-only]')) el.remove()
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const name of [...el.getAttributeNames()]) {
      if (name === 'class' || name === 'style' || name.startsWith('data-')) el.removeAttribute(name)
    }
  }
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`)
  svg.setAttribute('width', `${box.width}mm`)
  svg.setAttribute('height', `${box.height}mm`)
  svg.setAttribute('font-family', FONT)
  const ns = 'http://www.w3.org/2000/svg'
  const paper = svg.ownerDocument.createElementNS(ns, 'rect')
  for (const [k, v] of Object.entries({ ...box, fill: options.background })) {
    paper.setAttribute(k, String(v))
  }
  svg.prepend(paper)
  if (options.font) {
    const style = svg.ownerDocument.createElementNS(ns, 'style')
    style.textContent = `@font-face{font-family:'Hanken Grotesk';src:url(${options.font}) format('truetype');font-weight:100 900}`
    svg.prepend(style)
  }
  return fillInColours(new XMLSerializer().serializeToString(svg), options.colour)
}

export async function pictureFont(): Promise<string | undefined> {
  try {
    const blob = await (await fetch(FONT_URL)).blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = () => reject(reader.error ?? new Error('Could not read the font'))
      reader.readAsDataURL(blob)
    })
  } catch {
    return undefined
  }
}

/** Sharp enough for a printed page, and never too big to draw. */
export function pictureSize(box: SvgViewBox): { width: number; height: number } {
  const perMm = Math.min(12, 6000 / Math.max(box.width, box.height))
  return { width: Math.round(box.width * perMm), height: Math.round(box.height * perMm) }
}

export async function picturePng(svg: string, box: SvgViewBox): Promise<Blob> {
  const { width, height } = pictureSize(box)
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not draw the picture')
  // The edge of the drawing can fall between two dots; no see-through border.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(image, 0, 0, width, height)
  return await new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the picture'))),
      'image/png',
    ),
  )
}

export function pictureFileName(projectName: string, kind: 'png' | 'svg'): string {
  const slug = projectName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${slug || 'project'}-breadboard.${kind}`
}
