<script setup lang="ts">
import { pickAutoWireColor } from '@/services/map/wireColor'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { IconCamera, IconCopy, IconDown, IconExpand, IconSave } from '@/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { usePlatform } from '@skema/ui'
import type { PinRef } from '@skema/project-format'
import {
  BREADBOARD_HOLE_TOP_Y,
  LED_LENS_APPEARANCE,
  pressableLabel,
  selectModeFromModifiers,
  type Vec3,
  wireDisplayColor,
} from '@skema/scene'
import {
  buildPart2DLayouts,
  buildRoundedWireSvgPath,
  buildWireSvgPathsWithHops,
  computeAutoFitViewBox,
  resolve2DPinCoords,
  type Part2DLayout,
  type Pin2DLayout,
  type SvgViewBox,
  type Vec2Mm,
} from '@/services/breadboard2dLayout'
import { jumperKind, newWire, styledBends } from '@/services/jumpers'
import { arrangeView } from '@/services/arrangedLayout'
import {
  boardColour,
  LED_RADII_MM,
  partSymbol,
  pinLabel,
  type SymbolState,
} from '@/services/partSymbols'
import { lanePaths } from '@/services/wireLanes'
import { pictureFileName, pictureFont, picturePng, pictureSvg } from '@/services/viewPicture'
import { snapshotDefaultPath } from '@/services/cameraPanel'
import { getCatalogPart, getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { buildProjectNetsSummary, formatPinHoverTooltip } from '@/services/wireService'

import { wiredInside } from '@skema/parts/mounting'
import { controlSourcePartId } from '@skema/parts/sdk'
import { useBubbles } from '@/composables/useBubbles'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useProjectFilesStore } from '@/stores/projectFiles'
import { useSimulationStore } from '@/stores/simulation'
import { useThemeStore } from '@/stores/theme'
import { useToastsStore } from '@/stores/toasts'

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()
const themeStore = useThemeStore()
const filesStore = useProjectFilesStore()
const toasts = useToastsStore()
const platform = usePlatform()

/** While a picture is made: light colours, and nothing marked as selected. */
const takingPicture = ref(false)
const wireColor = (hex: string) => wireDisplayColor(hex, themeStore.dark && !takingPicture.value)
const damageOf = (partInstanceId: string) => simStore.damageByPartId[partInstanceId]

const isSelected = (partId: string) => !takingPicture.value && editorStore.isPartSelected(partId)

const svgRef = ref<SVGSVGElement | null>(null)
const cursorSvg = ref<Vec2Mm | null>(null)
const hoveredPin2d = ref<{
  partInstanceId: string
  pinId: string
  screenX: number
  screenY: number
} | null>(null)

const visibleParts = computed(() => {
  const catalog = getEffectiveManifestCatalog()
  // Only what has wires here: no bare pieces of an arm, and no joints with their wires inside it.
  const inside = wiredInside(projectStore.parts, catalog)
  return projectStore.parts.filter((p) => {
    const manifest = catalog.get(p.partId)
    const bare = manifest?.category === 'mechanics' && manifest.pins.length === 0
    return !editorStore.isPartHidden(p.id) && !inside.has(p.id) && !bare
  })
})
const arranged = computed(() =>
  editorStore.breadboardArranged
    ? arrangeView(visibleParts.value, projectStore.wires, getEffectiveManifestCatalog())
    : null,
)
const layouts = computed<readonly Part2DLayout[]>(
  () => arranged.value?.layouts ?? buildPart2DLayouts(visibleParts.value),
)
const wirePoints = computed(() =>
  arranged.value ? [...arranged.value.wires.values()].flat() : undefined,
)

/** Names and values stay the right way up on a part that is turned around. */
const upright = (layout: Part2DLayout) => {
  const turn = ((layout.yawDeg % 360) + 360) % 360
  return turn > 91 && turn < 271 ? 'rotate(180)' : undefined
}
/** Names of stacked boards one under the other. */
const mountedDepth = (layout: Part2DLayout): number => {
  const host = layouts.value.find((l) => l.part.id === layout.mountedOn)
  return host ? 1 + mountedDepth(host) : 0
}

const VIEWS = [
  { arranged: false, label: 'As in 3D', tip: 'Every part where it is in 3D' },
  { arranged: true, label: 'Arranged', tip: 'Lined up neatly; nothing moves in 3D' },
] as const

// Render breadboards underneath components so plugged-in LEDs/resistors appear on top
const orderedLayouts = computed<Part2DLayout[]>(() => [
  ...layouts.value.filter((l) => l.isBreadboard),
  ...layouts.value.filter((l) => !l.isBreadboard && !l.mountedOn),
  // A mounted board is an outline on top of its board.
  ...layouts.value.filter((l) => l.mountedOn),
])

/** Pins stay quiet until the pointer, a net or the wire tool asks for them. */
const wiring = computed(() => editorStore.activeTool === 'wire' && !simStore.isEditingLocked)
/** `underPill`: the view pill and the run bar float on this view. */
const props = withDefaults(defineProps<{ underPill?: boolean }>(), { underPill: true })
const fitBox = () => {
  const el = svgRef.value?.getBoundingClientRect()
  return computeAutoFitViewBox(
    layouts.value,
    el
      ? {
          width: el.width,
          height: el.height,
          top: props.underPill ? 100 : 48,
          // The jumper picker opens above the run bar.
          bottom: props.underPill && wiring.value ? 148 : 72,
        }
      : undefined,
    wirePoints.value,
  )
}
const viewBox = ref<SvgViewBox>(computeAutoFitViewBox(layouts.value, undefined, wirePoints.value))
// Keeps the whole board in view while the window or a panel changes size, until someone pans.
let resize: ResizeObserver | undefined
onMounted(() => {
  if (!svgRef.value || typeof ResizeObserver === 'undefined') return
  resize = new ResizeObserver(() => {
    if (!hasUserPanned) viewBox.value = fitBox()
  })
  resize.observe(svgRef.value)
})
onBeforeUnmount(() => resize?.disconnect())
let hasUserPanned = false

watch(
  () => [projectStore.project.parts.length, arranged.value, wiring.value],
  () => {
    if (!hasUserPanned) {
      viewBox.value = fitBox()
    }
  },
)
watch(
  () => editorStore.breadboardArranged,
  () => resetFit(),
)

const viewBoxAttr = computed(
  () => `${viewBox.value.x} ${viewBox.value.y} ${viewBox.value.width} ${viewBox.value.height}`,
)

const projectNets = computed(() => buildProjectNetsSummary(projectStore.circuit))

const activeHighlightedNet = computed(() =>
  editorStore.highlightedNetId
    ? (projectNets.value.find((n) => n.id === editorStore.highlightedNetId) ?? null)
    : null,
)

const highlightedWireIdSet = computed(() => new Set(activeHighlightedNet.value?.wireIds ?? []))
const highlightedNetPinSet = computed(
  () =>
    new Set((activeHighlightedNet.value?.pins ?? []).map((p) => `${p.partInstanceId}:${p.pinId}`)),
)

const renderedWires = computed(() => {
  const items = projectStore.wires
    .map((wire) => {
      const start = resolve2DPinCoords(layouts.value, wire.from)
      const end = resolve2DPinCoords(layouts.value, wire.to)
      if (!start || !end) return null
      const lanes = arranged.value?.wires.get(wire.id)
      const bendsMm: readonly (readonly [number, number])[] = lanes
        ? lanes.slice(1, -1).map((p) => [p.x, p.y] as const)
        : wire.bends.length > 0
          ? wire.bends
          : (wire.bends3d ?? []).map((p) => [p[0] * 1000, p[2] * 1000] as const)
      const bends = lanes ? bendsMm : styledBends(start, end, bendsMm, wire.style, wire.bendCorner)
      return { wire, start, end, bends }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
  // Newer wires jump over older ones where they cross (Wire Hop-overs v1).
  const view = arranged.value
  const paths = view
    ? lanePaths(items.map((item) => view.wires.get(item.wire.id) ?? [item.start, item.end]))
    : buildWireSvgPathsWithHops(items)
  return items.map((item, i) => ({
    wire: item.wire,
    path: paths[i]!,
    ends: [item.start, item.end],
    selected: !takingPicture.value && item.wire.id === editorStore.selectedWireId,
    highlighted: !takingPicture.value && highlightedWireIdSet.value.has(item.wire.id),
  }))
})

const ribbonPaths = computed(() => lanePaths([...(arranged.value?.ribbons.values() ?? [])]))
const wireWidth = computed(() => (arranged.value ? 0.95 : 1.2))

const draftWirePath = computed<string | null>(() => {
  const draft = editorStore.draftWire
  if (!draft || simStore.isEditingLocked) return null
  const start = resolve2DPinCoords(layouts.value, draft.from)
  const end = hoveredPin2d.value
    ? resolve2DPinCoords(layouts.value, {
        partInstanceId: hoveredPin2d.value.partInstanceId,
        pinId: hoveredPin2d.value.pinId,
      })
    : cursorSvg.value
  if (!start || !end) return null
  // Bends belong to the places in 3D; the arranged view finds the way itself.
  const bendsMm = (arranged.value ? [] : draft.bends3d).map(
    (p) => [p[0] * 1000, p[2] * 1000] as const,
  )
  const { style } = jumperKind(editorStore.nextWire.kind)
  return buildRoundedWireSvgPath(start, end, styledBends(start, end, bendsMm, style))
})

const hoverTooltip = computed(() => {
  const h = hoveredPin2d.value
  if (!h) return null
  const part = projectStore.project.parts.find((p) => p.id === h.partInstanceId)
  const info = formatPinHoverTooltip(part, h.pinId)
  return {
    ...info,
    style: {
      left: `${Math.max(12, Math.round(h.screenX + 14))}px`,
      top: `${Math.max(12, Math.round(h.screenY - 46))}px`,
    },
  }
})

const bubbles = useBubbles()
const badges2d = computed(() =>
  bubbles.value
    .map((b) => {
      const pos = resolve2DPinCoords(layouts.value, {
        partInstanceId: b.partInstanceId,
        pinId: b.pinId,
      })
      if (!pos) return null
      return { ...b, x: pos.x, y: pos.y }
    })
    .filter((b): b is NonNullable<typeof b> => b !== null),
)

function clientToSvg(clientX: number, clientY: number): Vec2Mm | null {
  const svg = svgRef.value
  if (!svg) return null
  const rect = svg.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const scaleX = viewBox.value.width / rect.width
  const scaleY = viewBox.value.height / rect.height
  // preserveAspectRatio="xMidYMid meet"
  const scale = Math.max(scaleX, scaleY)
  const renderedW = viewBox.value.width / scale
  const renderedH = viewBox.value.height / scale
  const offsetX = (rect.width - renderedW) / 2
  const offsetY = (rect.height - renderedH) / 2
  return {
    x: viewBox.value.x + (clientX - rect.left - offsetX) * scale,
    y: viewBox.value.y + (clientY - rect.top - offsetY) * scale,
  }
}

let panState: { startX: number; startY: number; startBox: SvgViewBox } | null = null
let potDragState: { partId: string; startX: number; startRatio: number } | null = null
let activeButtonId: string | null = null

function onWheel(event: WheelEvent) {
  event.preventDefault()
  const pt = clientToSvg(event.clientX, event.clientY)
  if (!pt) return
  hasUserPanned = true
  const factor = event.deltaY > 0 ? 1.14 : 1 / 1.14
  const nextW = Math.min(1800, Math.max(32, viewBox.value.width * factor))
  const nextH = Math.min(1400, Math.max(24, viewBox.value.height * factor))
  const ratioW = nextW / viewBox.value.width
  const ratioH = nextH / viewBox.value.height
  viewBox.value = {
    x: pt.x - (pt.x - viewBox.value.x) * ratioW,
    y: pt.y - (pt.y - viewBox.value.y) * ratioH,
    width: nextW,
    height: nextH,
  }
}

function onSvgPointerDown(event: PointerEvent) {
  if (event.button === 2 || event.button === 1) {
    event.preventDefault()
    hasUserPanned = true
    panState = {
      startX: event.clientX,
      startY: event.clientY,
      startBox: { ...viewBox.value },
    }
    window.addEventListener('pointermove', onWindowPanMove)
    window.addEventListener('pointerup', onWindowPanUp)
    return
  }

  if (event.button !== 0) return
  if (editorStore.activeTool === 'wire' && editorStore.draftWire && !simStore.isEditingLocked) {
    const pt = clientToSvg(event.clientX, event.clientY)
    if (pt && !arranged.value) {
      const bend3d: Vec3 = [pt.x / 1000, BREADBOARD_HOLE_TOP_Y + 0.015, pt.y / 1000]
      editorStore.addDraftWireBend(bend3d)
    }
    return
  }

  // Click empty canvas clears selection
  editorStore.selectPart(null)
  editorStore.selectWire(null)
}

function onSvgPointerMove(event: PointerEvent) {
  cursorSvg.value = clientToSvg(event.clientX, event.clientY)
}

function onWindowPanMove(event: PointerEvent) {
  if (!panState || !svgRef.value) return
  const rect = svgRef.value.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const scale = Math.max(
    panState.startBox.width / rect.width,
    panState.startBox.height / rect.height,
  )
  const dx = (event.clientX - panState.startX) * scale
  const dy = (event.clientY - panState.startY) * scale
  viewBox.value = {
    ...panState.startBox,
    x: panState.startBox.x - dx,
    y: panState.startBox.y - dy,
  }
}

function onWindowPanUp() {
  window.removeEventListener('pointermove', onWindowPanMove)
  window.removeEventListener('pointerup', onWindowPanUp)
  panState = null
}

function onWindowButtonUp() {
  window.removeEventListener('pointerup', onWindowButtonUp)
  window.removeEventListener('pointercancel', onWindowButtonUp)
  if (activeButtonId) {
    const id = activeButtonId
    activeButtonId = null
    void simStore.pressByHand(id, false)
  }
}

function onWindowPotMove(event: PointerEvent) {
  if (!potDragState) return
  const delta = (event.clientX - potDragState.startX) / 120
  const next = Math.min(1, Math.max(0, Math.round((potDragState.startRatio + delta) * 100) / 100))
  void simStore.setPotRatio(potDragState.partId, next)
}

function onWindowPotUp() {
  window.removeEventListener('pointermove', onWindowPotMove)
  window.removeEventListener('pointerup', onWindowPotUp)
  window.removeEventListener('pointercancel', onWindowPotUp)
  potDragState = null
}

function onPartPointerDown(layout: Part2DLayout, event: PointerEvent) {
  if (event.button !== 0) return
  if (editorStore.activeTool === 'wire' && !simStore.isEditingLocked) return
  event.stopPropagation()

  if (simStore.isEditingLocked) {
    // A user's copy of an input part works like the original (Custom Controls v1, D).
    const source = controlSourcePartId(
      layout.partId,
      getEffectiveManifestCatalog().get(layout.partId),
    )
    if (PRESSABLE.has(source)) {
      activeButtonId = layout.part.id
      void simStore.pressByHand(layout.part.id, true, { hold: event.shiftKey })
      editorStore.selectPart(layout.part.id)
      window.addEventListener('pointerup', onWindowButtonUp)
      window.addEventListener('pointercancel', onWindowButtonUp)
      return
    }
    if (source === 'pot_rotary_10k' || source === 'pot_trimmer_10k') {
      potDragState = {
        partId: layout.part.id,
        startX: event.clientX,
        startRatio: simStore.getPotRatio(layout.part.id),
      }
      editorStore.selectPart(layout.part.id)
      window.addEventListener('pointermove', onWindowPotMove)
      window.addEventListener('pointerup', onWindowPotUp)
      window.addEventListener('pointercancel', onWindowPotUp)
      return
    }
    if (source === 'switch_toggle' || source === 'switch_slide') {
      void simStore.toggleSwitchPosition(layout.part.id)
      editorStore.selectPart(layout.part.id)
      return
    }
    if (source === 'touch_ttp223') {
      const mode = layout.part.properties.mode ?? 'momentary'
      if (mode === 'toggle') {
        void simStore.toggleTouchActive(layout.part.id)
      } else {
        void simStore.setTouchActive(layout.part.id, true)
        const release = () => {
          window.removeEventListener('pointerup', release)
          window.removeEventListener('pointercancel', release)
          void simStore.setTouchActive(layout.part.id, false)
        }
        window.addEventListener('pointerup', release)
        window.addEventListener('pointercancel', release)
      }
      editorStore.selectPart(layout.part.id)
      return
    }
  }

  // Single select as before; Shift adds and Ctrl removes (box select is 3D-only, ADR-063).
  const mode = selectModeFromModifiers(event)
  if (mode === 'replace') editorStore.selectPart(layout.part.id)
  else editorStore.updatePartSelection([layout.part.id], mode)
}

/** Pointing at a part says its name; at a button in a run, what it does, as in 3D. */
const pressable = ref<{ label: string; x: number; y: number } | null>(null)
const PRESSABLE = new Set(['button_6x6', 'button_12x12', 'touch_ttp223'])
function onPartEnter(layout: Part2DLayout, event: PointerEvent) {
  if (layout.isBreadboard || wiring.value) return
  const source = controlSourcePartId(
    layout.partId,
    getEffectiveManifestCatalog().get(layout.partId),
  )
  const rect = svgRef.value?.getBoundingClientRect()
  if (!rect) return
  pressable.value = {
    label:
      simStore.isEditingLocked && PRESSABLE.has(source)
        ? pressableLabel(source, layout.part.name, null)
        : layout.part.name,
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
}

/** The view as an SVG in light colours, whatever theme the app has. */
async function makePicture(): Promise<{ svg: string; box: SvgViewBox }> {
  const font = await pictureFont()
  const box = computeAutoFitViewBox(layouts.value, undefined, wirePoints.value)
  const page = document.documentElement
  const dark = page.classList.contains('dark')
  takingPicture.value = true
  try {
    await nextTick()
    // Read in the same moment, so the light colours never reach the screen.
    page.classList.remove('dark')
    const style = getComputedStyle(page)
    const svg = pictureSvg(svgRef.value!, {
      box,
      background: '#ffffff',
      colour: (name) => style.getPropertyValue(name),
      font,
    })
    return { svg, box }
  } finally {
    page.classList.toggle('dark', dark)
    takingPicture.value = false
  }
}

async function savePicture(kind: 'png' | 'svg') {
  try {
    const { svg, box } = await makePicture()
    const path = await platform.saveFileDialog({
      title: 'Save the breadboard picture',
      defaultPath: snapshotDefaultPath(
        filesStore.currentFilePath,
        pictureFileName(projectStore.project.name, kind),
      ),
      filters: [
        kind === 'png'
          ? { name: 'PNG picture', extensions: ['png'] }
          : { name: 'SVG drawing', extensions: ['svg'] },
      ],
    })
    if (!path) return
    const bytes =
      kind === 'png'
        ? new Uint8Array(await (await picturePng(svg, box)).arrayBuffer())
        : new TextEncoder().encode(svg)
    await platform.writeBinaryFile(path, bytes)
    toasts.show('Picture saved.', 'success')
  } catch (error) {
    toasts.show(`Could not save the picture. ${(error as Error).message}`, 'error')
  }
}

async function copyPicture() {
  try {
    const picture = makePicture().then(({ svg, box }) => picturePng(svg, box))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })])
    toasts.show('Picture copied. Paste it in your document.', 'success')
  } catch (error) {
    toasts.show(`Could not copy the picture. ${(error as Error).message}`, 'error')
  }
}

function onWireClick(wireId: string, event: MouseEvent) {
  if (editorStore.activeTool === 'wire' && !simStore.isEditingLocked) return
  event.stopPropagation()
  editorStore.selectWire(wireId)
}

function onPinEnter(partInstanceId: string, pinId: string, event: PointerEvent) {
  const rect = svgRef.value?.getBoundingClientRect()
  const sx = rect ? event.clientX - rect.left : event.clientX
  const sy = rect ? event.clientY - rect.top : event.clientY
  hoveredPin2d.value = { partInstanceId, pinId, screenX: sx, screenY: sy }
  editorStore.setHoveredPin(partInstanceId, pinId)
}

function onPinLeave(partInstanceId: string, pinId: string) {
  if (hoveredPin2d.value?.partInstanceId === partInstanceId && hoveredPin2d.value.pinId === pinId) {
    hoveredPin2d.value = null
  }
  if (
    editorStore.hoveredPin?.partInstanceId === partInstanceId &&
    editorStore.hoveredPin.pinId === pinId
  ) {
    editorStore.clearHoveredPin()
  }
}

function onPinClick(partInstanceId: string, pinId: string, event: PointerEvent) {
  if (event.button !== 0) return
  if (editorStore.activeTool !== 'wire' || simStore.isEditingLocked) return
  event.stopPropagation()

  const refPin: PinRef = { partInstanceId, pinId }
  const draft = editorStore.draftWire
  if (!draft) {
    const color = pickAutoWireColor({
      from: refPin,
      parts: projectStore.project.parts,
      wires: projectStore.project.wires,
    })
    editorStore.startDraftWire(refPin, editorStore.nextWire.color ?? color)
    return
  }

  if (draft.from.partInstanceId === partInstanceId && draft.from.pinId === pinId) return

  const wire = newWire(projectStore.project, draft, refPin, editorStore.nextWire)
  projectStore.run('add_wire', wire)
  editorStore.cancelDraftWire()
  editorStore.selectWire(wire.id)
}

function resetFit() {
  hasUserPanned = false
  viewBox.value = fitBox()
}

function ledHexForPart(layout: Part2DLayout): string {
  const catalog = getCatalogPart(layout.partId)
  const raw = Object.hasOwn(layout.part.properties, 'color')
    ? layout.part.properties.color
    : catalog?.properties.color
  const key = typeof raw === 'string' ? raw.toLowerCase() : 'red'
  return LED_LENS_APPEARANCE[key]?.hex ?? '#d01f19'
}

const pinActive = (partId: string, pinId: string) =>
  highlightedNetPinSet.value.has(`${partId}:${pinId}`) ||
  (editorStore.hoveredPin?.partInstanceId === partId && editorStore.hoveredPin.pinId === pinId)

const plugged = (layout: Part2DLayout) =>
  layouts.value.some(
    (b) =>
      b.isBreadboard &&
      Math.abs(b.cx - layout.cx) < b.widthMm / 2 + b.heightMm / 2 &&
      Math.abs(b.cy - layout.cy) < b.widthMm / 2 + b.heightMm / 2 &&
      layout.pins.length > 0 &&
      b.pins.some(
        (h) =>
          Math.abs(h.wx - layout.pins[0]!.wx) < 0.5 && Math.abs(h.wy - layout.pins[0]!.wy) < 0.5,
      ),
  )
const pluggedIds = computed(
  () => new Set(layouts.value.filter((l) => !l.isBreadboard && plugged(l)).map((l) => l.part.id)),
)
function pinLook(layout: Part2DLayout, pin: Pin2DLayout): { r: number; fill: string } {
  if (pinActive(layout.part.id, pin.pinId)) return { r: 1, fill: 'var(--skema-selection)' }
  if (layout.isBreadboard) return { r: 0.5, fill: '#4a4d57' }
  // A leg in a hole is already drawn; loose parts show where a wire goes.
  if (pluggedIds.value.has(layout.part.id)) {
    return { r: wiring.value ? 0.55 : 0, fill: '#a9b0be' }
  }
  return { r: arranged.value ? 0.62 : 0.5, fill: '#dfe3ea' }
}

function symbolState(layout: Part2DLayout): SymbolState {
  const id = layout.part.id
  const visual = simStore.partVisualByPartId[id]
  const isLed = Object.hasOwn(LED_RADII_MM, layout.partId)
  let glow: SymbolState['glow']
  if (isLed) glow = { color: ledHexForPart(layout), level: simStore.ledBrightnessByPartId[id] ?? 0 }
  else if (visual?.kind === 'rgb') {
    const { r, g, b } = visual
    const level = Math.max(r, g, b)
    const part = (v: number) => Math.round((level > 0 ? v / level : 0) * 255)
    glow = { color: `rgb(${part(r)} ${part(g)} ${part(b)})`, level }
  }
  return {
    glow,
    pressed: simStore.pressedButtonIds.has(id),
    turn: layout.partId.startsWith('pot_') ? simStore.getPotRatio(id) : undefined,
    switchedTo: layout.partId.startsWith('switch_') ? simStore.getSwitchPosition(id) : undefined,
    levers: layout.partId.startsWith('dip_switch') ? simStore.getDipState(id) : undefined,
    lamps: visual?.kind === 'sensor' ? visual.lamps : undefined,
    boardLight: (simStore.boardLedsByPartId[id]?.l13 ?? 0) > 0.05,
  }
}
const manifestOf = (partId: string) => getEffectiveManifestCatalog().get(partId)
const symbolOf = (layout: Part2DLayout) =>
  partSymbol(layout, manifestOf(layout.partId), symbolState(layout))

function onShapeDown(layout: Part2DLayout, lever: number | undefined, event: PointerEvent) {
  if (lever === undefined || !simStore.isEditingLocked) return
  event.stopPropagation()
  void simStore.toggleDipSwitch(layout.part.id, lever)
}

/** Where the letters a-j and every fifth column number go on a breadboard. */
function boardMarks(layout: Part2DLayout) {
  const marks: { key: string; text: string; x: number; y: number }[] = []
  for (const hole of layout.pins) {
    const [, row, column] = /^([a-j])(\d+)$/.exec(hole.pinId) ?? []
    if (!row || !column) continue
    if (column === '1') marks.push({ key: row, text: row, x: hole.lx - 1.9, y: hole.ly })
    if ((row === 'a' || row === 'j') && (column === '1' || Number(column) % 5 === 0)) {
      const y = hole.ly + (row === 'a' ? 2.2 : -2.2)
      marks.push({ key: hole.pinId, text: column, x: hole.lx, y })
    }
  }
  return marks
}
</script>

<template>
  <div
    class="relative h-full w-full overflow-hidden bg-skema-viewport select-none"
    @contextmenu.prevent
  >
    <svg
      ref="svgRef"
      :viewBox="viewBoxAttr"
      preserveAspectRatio="xMidYMid meet"
      aria-label="2D Breadboard wiring view"
      :class="[
        'h-full w-full',
        editorStore.activeTool === 'wire' && !simStore.isEditingLocked
          ? 'cursor-crosshair'
          : 'cursor-default',
      ]"
      @wheel="onWheel"
      @pointerdown="onSvgPointerDown"
      @pointermove="onSvgPointerMove"
    >
      <defs>
        <pattern id="skema-2d-grid-minor" width="2.54" height="2.54" patternUnits="userSpaceOnUse">
          <path
            d="M 2.54 0 L 0 0 0 2.54"
            fill="none"
            stroke="var(--skema-border-default)"
            stroke-width="0.16"
          />
        </pattern>
        <pattern id="skema-2d-grid-major" width="25.4" height="25.4" patternUnits="userSpaceOnUse">
          <rect width="25.4" height="25.4" fill="url(#skema-2d-grid-minor)" />
          <path
            d="M 25.4 0 L 0 0 0 25.4"
            fill="none"
            stroke="var(--skema-grid-major)"
            stroke-width="0.32"
          />
        </pattern>
      </defs>

      <!-- Infinite metric 2.54 mm grid; not in a saved picture -->
      <rect
        data-screen-only
        :x="viewBox.x - viewBox.width"
        :y="viewBox.y - viewBox.height"
        :width="viewBox.width * 3"
        :height="viewBox.height * 3"
        fill="url(#skema-2d-grid-major)"
      />

      <!-- Parts & Breadboards -->
      <g
        v-for="layout in orderedLayouts"
        :key="layout.part.id"
        :transform="`translate(${layout.cx} ${layout.cy}) rotate(${-layout.yawDeg})`"
        @pointerdown="onPartPointerDown(layout, $event)"
        @pointerenter="onPartEnter(layout, $event)"
        @pointerleave="pressable = null"
      >
        <!-- Mounted expansion board: an outline with its name on top of its board -->
        <template v-if="layout.mountedOn">
          <rect
            :x="-layout.widthMm / 2"
            :y="-layout.heightMm / 2"
            :width="layout.widthMm"
            :height="layout.heightMm"
            rx="1.8"
            fill="none"
            :stroke="isSelected(layout.part.id) ? 'var(--skema-selection)' : '#f59e0b'"
            :stroke-width="isSelected(layout.part.id) ? 0.9 : 0.6"
            stroke-dasharray="2.4 1.2"
            data-testid="mounted-outline"
          />
          <text
            x="0"
            :y="1.2 + 4.6 * mountedDepth(layout)"
            :transform="upright(layout)"
            text-anchor="middle"
            font-size="3"
            font-weight="600"
            fill="#fbbf24"
            class="pointer-events-none"
          >
            {{ layout.part.name }}
          </text>
          <!-- Arranged: a strip below the board for the pins the shield adds -->
          <template v-if="layout.strip">
            <rect
              :x="-layout.strip.widthMm / 2"
              :y="layout.strip.y"
              :width="layout.strip.widthMm"
              :height="layout.strip.heightMm"
              rx="1.2"
              :fill="boardColour(layout.partId, manifestOf(layout.partId)?.category)"
              stroke="#00000040"
              stroke-width="0.35"
            />
            <text
              v-for="pin in layout.pins.filter((p) => !p.onHost)"
              :key="pin.pinId"
              v-bind="pinLabel(pin, -1, layout.strip.heightMm < 10).at"
              class="pointer-events-none"
            >
              {{ pinLabel(pin, -1, layout.strip.heightMm < 10).text }}
            </text>
          </template>
        </template>

        <!-- Breadboard 2D graphic -->
        <template v-else-if="layout.isBreadboard">
          <rect
            :x="-layout.widthMm / 2"
            :y="-layout.heightMm / 2"
            :width="layout.widthMm"
            :height="layout.heightMm"
            rx="2"
            fill="#faf8f3"
            :stroke="isSelected(layout.part.id) ? 'var(--skema-selection)' : '#d4d4d8'"
            :stroke-width="isSelected(layout.part.id) ? 0.9 : 0.45"
          />
          <!-- Center DIP trough -->
          <rect
            :x="-layout.widthMm / 2 + 2"
            y="-1.4"
            :width="layout.widthMm - 4"
            height="2.8"
            rx="0.6"
            fill="#eceae4"
          />
          <!-- Power rail lines on 400 / 830 breadboards -->
          <template v-if="layout.partId !== 'breadboard_170'">
            <line
              :x1="-layout.widthMm / 2 + 3"
              :x2="layout.widthMm / 2 - 3"
              y1="-25.7"
              y2="-25.7"
              stroke="#2563eb"
              stroke-width="0.4"
            />
            <line
              :x1="-layout.widthMm / 2 + 3"
              :x2="layout.widthMm / 2 - 3"
              y1="-20.0"
              y2="-20.0"
              stroke="#dc2626"
              stroke-width="0.4"
            />
            <line
              :x1="-layout.widthMm / 2 + 3"
              :x2="layout.widthMm / 2 - 3"
              y1="20.0"
              y2="20.0"
              stroke="#dc2626"
              stroke-width="0.4"
            />
            <line
              :x1="-layout.widthMm / 2 + 3"
              :x2="layout.widthMm / 2 - 3"
              y1="25.7"
              y2="25.7"
              stroke="#2563eb"
              stroke-width="0.4"
            />
          </template>

          <!-- Row letters and column numbers, as printed on the board -->
          <g
            class="pointer-events-none"
            :transform="upright(layout)"
            fill="#8b8b94"
            font-size="1.7"
            text-anchor="middle"
          >
            <text v-for="m in boardMarks(layout)" :key="m.key" :x="m.x" :y="m.y + 0.6">
              {{ m.text }}
            </text>
          </g>
        </template>

        <!-- Every other part: its drawing -->
        <template v-else>
          <template v-for="(shape, i) in symbolOf(layout).shapes" :key="i">
            <text
              v-if="shape.tag === 'text'"
              v-bind="shape.at"
              :transform="shape.at.transform?.toString() ?? upright(layout)"
              class="pointer-events-none"
            >
              {{ shape.text }}
            </text>
            <component
              :is="shape.tag"
              v-else
              v-bind="shape.at"
              @pointerdown="onShapeDown(layout, shape.lever, $event)"
            />
          </template>
          <!-- Too much voltage or current: glowing while it heats, scorched once it is gone -->
          <g v-if="damageOf(layout.part.id)" class="pointer-events-none" data-testid="damage-2d">
            <rect
              :x="-layout.widthMm / 2 - 0.4"
              :y="-layout.heightMm / 2 - 0.4"
              :width="layout.widthMm + 0.8"
              :height="layout.heightMm + 0.8"
              rx="1.6"
              :fill="damageOf(layout.part.id)!.burnt ? '#0b0b0d' : '#f97316'"
              :fill-opacity="
                damageOf(layout.part.id)!.burnt ? 0.72 : damageOf(layout.part.id)!.heat * 0.5
              "
            />
            <g
              v-if="damageOf(layout.part.id)!.burnt"
              stroke="#f97316"
              stroke-width="0.7"
              stroke-linecap="round"
            >
              <line x1="-2" y1="-2" x2="2" y2="2" />
              <line x1="2" y1="-2" x2="-2" y2="2" />
            </g>
          </g>
          <!-- A button that is held down -->
          <circle
            v-if="simStore.isHeld(layout.part.id)"
            r="4.4"
            fill="var(--skema-selection)"
            fill-opacity="0.28"
            stroke="var(--skema-selection)"
            stroke-width="0.4"
            data-testid="held-2d"
            class="pointer-events-none"
          />
          <rect
            v-if="isSelected(layout.part.id)"
            :x="-layout.widthMm / 2 - 0.8"
            :y="-layout.heightMm / 2 - 0.8"
            :width="layout.widthMm + 1.6"
            :height="layout.heightMm + 1.6"
            rx="2"
            fill="none"
            stroke="var(--skema-selection)"
            stroke-width="0.7"
            class="pointer-events-none"
          />
        </template>

        <!-- Pins and holes: small, with room around them to point at -->
        <template v-for="pin in layout.pins" :key="pin.pinId">
          <template v-if="!pin.onHost">
            <circle
              v-if="pinLook(layout, pin).r > 0"
              :cx="pin.lx"
              :cy="pin.ly"
              :r="pinLook(layout, pin).r"
              :fill="pinLook(layout, pin).fill"
              class="pointer-events-none"
            />
            <circle
              data-screen-only
              data-testid="pin-2d"
              :data-pin="pin.pinId"
              :cx="pin.lx"
              :cy="pin.ly"
              r="1.15"
              fill="transparent"
              :class="wiring ? 'cursor-crosshair' : undefined"
              @pointerenter="onPinEnter(layout.part.id, pin.pinId, $event)"
              @pointerleave="onPinLeave(layout.part.id, pin.pinId)"
              @pointerdown="onPinClick(layout.part.id, pin.pinId, $event)"
            />
          </template>
        </template>

        <!-- Name of a loose part that is drawn as a symbol -->
        <text
          v-if="layout.style === 'captioned'"
          x="0"
          :y="layout.heightMm / 2 + 4"
          text-anchor="middle"
          font-size="2.6"
          font-weight="600"
          fill="var(--skema-text-primary)"
          class="pointer-events-none"
        >
          {{ layout.part.name }}
        </text>
      </g>

      <!-- Ribbon cables -->
      <path
        v-for="ribbon in ribbonPaths"
        :key="ribbon"
        :d="ribbon"
        fill="none"
        stroke="#9ca3af"
        stroke-width="4"
        class="pointer-events-none"
      />

      <!-- Wires with rounded bends -->
      <g>
        <g v-for="item in renderedWires" :key="item.wire.id">
          <!-- Selection / net halo -->
          <path
            v-if="item.selected || item.highlighted"
            :d="item.path"
            fill="none"
            :stroke="item.selected ? 'var(--skema-selection)' : wireColor(item.wire.color)"
            stroke-opacity="0.35"
            stroke-width="3.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <!-- Main wire stroke -->
          <path
            :d="item.path"
            fill="none"
            :stroke="wireColor(item.wire.color)"
            :stroke-width="item.selected || item.highlighted ? wireWidth + 0.5 : wireWidth"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="cursor-pointer"
            @click="onWireClick(item.wire.id, $event)"
          />
          <!-- Where it goes in -->
          <circle
            v-for="(end, i) in item.ends"
            :key="i"
            :cx="end.x"
            :cy="end.y"
            :r="wireWidth * 0.62"
            :fill="wireColor(item.wire.color)"
            stroke="#00000059"
            stroke-width="0.25"
            class="pointer-events-none"
          />
        </g>

        <!-- Dashed draft wire -->
        <path
          v-if="draftWirePath && editorStore.draftWire"
          :d="draftWirePath"
          fill="none"
          :stroke="wireColor(editorStore.draftWire.color)"
          stroke-width="1.4"
          stroke-dasharray="2.4 1.6"
          stroke-linecap="round"
          class="pointer-events-none"
        />
      </g>

      <!-- Live floating pin badges in 2D -->
      <g v-for="badge in badges2d" :key="badge.id" data-screen-only class="pointer-events-none">
        <rect
          :x="badge.x - 10"
          :y="badge.y - 7.5"
          width="20"
          height="4.8"
          rx="1.2"
          :fill="badge.tone === 'high' ? 'var(--skema-status-run)' : 'var(--skema-bg-inverse)'"
        />
        <text
          :x="badge.x"
          :y="badge.y - 4.3"
          text-anchor="middle"
          font-size="2.3"
          font-family="monospace"
          font-weight="700"
          fill="var(--skema-text-inverse)"
        >
          {{ badge.text }}
        </text>
      </g>
    </svg>

    <!-- Top right: which arrangement, fit, picture -->
    <div
      :class="[
        'pointer-events-auto absolute right-3 z-10 flex items-center gap-1.5',
        underPill ? 'top-16' : 'top-3',
      ]"
    >
      <div
        role="radiogroup"
        aria-label="Arrangement"
        class="flex h-8 items-center rounded-full border border-skema-border bg-skema-panel p-0.5 shadow-float"
      >
        <button
          v-for="v in VIEWS"
          :key="v.label"
          type="button"
          role="radio"
          :aria-checked="editorStore.breadboardArranged === v.arranged"
          :title="v.tip"
          :data-testid="v.arranged ? 'breadboard-arranged' : 'breadboard-as-3d'"
          :class="[
            'h-full rounded-full px-3 text-[13.5px] font-medium transition-colors',
            editorStore.breadboardArranged === v.arranged
              ? 'bg-brand text-on-ink'
              : 'text-skema-text hover:bg-skema-subtle',
          ]"
          @click="editorStore.setBreadboardArranged(v.arranged)"
        >
          {{ v.label }}
        </button>
      </div>
      <button
        type="button"
        title="Fit all parts in 2D view"
        aria-label="Fit 2D view"
        class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border bg-skema-panel px-3 text-[13.5px] font-medium text-skema-text shadow-float transition-colors hover:bg-skema-subtle"
        @click="resetFit"
      >
        <IconExpand class="size-[17px] text-skema-muted" />
        <span>Fit</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            data-testid="breadboard-picture"
            :disabled="layouts.length === 0"
            class="inline-flex h-8 items-center gap-1.5 rounded-full border border-skema-border bg-skema-panel pr-2 pl-3 text-[13.5px] font-medium text-skema-text shadow-float transition-colors hover:bg-skema-subtle disabled:opacity-50 data-[state=open]:bg-skema-subtle"
          >
            <IconCamera class="size-[17px] text-skema-muted" />
            <span>Picture</span>
            <IconDown class="size-4 text-skema-muted" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" class="w-60">
          <DropdownMenuItem data-testid="picture-copy" @select="void copyPicture()">
            <IconCopy class="size-4 text-skema-muted" />
            Copy picture
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="picture-png" @select="void savePicture('png')">
            <IconSave class="size-4 text-skema-muted" />
            Save as picture (PNG)
          </DropdownMenuItem>
          <DropdownMenuItem data-testid="picture-svg" @select="void savePicture('svg')">
            <IconSave class="size-4 text-skema-muted" />
            Save as drawing (SVG)
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>

    <!-- What a button does, in a run -->
    <div
      v-if="pressable && !hoverTooltip"
      :style="{ left: `${pressable.x + 14}px`, top: `${pressable.y - 34}px` }"
      class="pointer-events-none absolute z-20 rounded-lg bg-skema-inverse/95 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-on-ink shadow-md select-none"
      data-testid="control-tooltip"
    >
      {{ pressable.label }}
    </div>

    <!-- Dark pin hover tooltip -->
    <div
      v-if="hoverTooltip"
      :style="hoverTooltip.style"
      class="pointer-events-none absolute z-20 flex flex-col rounded-lg bg-skema-inverse/95 px-2.5 py-1.5 text-xs whitespace-nowrap text-on-ink shadow-md select-none"
    >
      <span class="font-semibold text-on-ink">{{ hoverTooltip.title }}</span>
      <span v-if="hoverTooltip.detail" class="text-xs text-on-ink/75">
        {{ hoverTooltip.detail }}
      </span>
    </div>
  </div>
</template>
