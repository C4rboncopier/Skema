<script setup lang="ts">
import { useThemeStore } from '@/stores/theme'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  IconError,
  IconModel,
  IconSuccess,
  IconTarget,
  IconFileCode,
  IconFileUp,
  IconSpinner,
  IconPlus,
  IconTrash,
  IconUpload,
} from '@/icons'
import { BEHAVIOUR_TEMPLATE_LABELS, BEHAVIOUR_TEMPLATES, partCatalog } from '@skema/parts'
import { customPartBadge, pinNeedsVoltage } from '@skema/parts/custom'
import type { SpecFeature, SpecFeatureKind } from '@skema/parts/spec'
import { PartBuilderViewport } from '@skema/scene'
import MonacoCodeEditor from '@/components/code/MonacoCodeEditor.vue'
import ControlsSection from '@/components/parts/ControlsSection.vue'
import { usePlatform } from '@skema/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useNumberScrub } from '@/composables/useNumberScrub'
import { pickSkemaPartFile, pickGlbFile, pickSpecFile } from '@/services/customPartsService'
import { BUILDER_CATEGORIES, BUILDER_PIN_TYPES, featureSpot } from '@/services/partBuilderService'
import { listLibraryParts } from '@/services/partsCatalog'
import { BASED_ON_PART_IDS, usePartBuilderStore } from '@/stores/partBuilder'
import type { Vec3 } from '@/types/customParts'

const platform = usePlatform()
const builder = usePartBuilderStore()
const themeStore = useThemeStore()

const dialogRef = ref<HTMLElement | null>(null)
/** Feature outlined in the preview while one of its numbers is scrolled or dragged. */
const highlightId = ref<string | null>(null)
let highlightTimer: ReturnType<typeof setTimeout> | null = null

useNumberScrub(dialogRef, {
  onGestureStart(input) {
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightId.value = input.closest<HTMLElement>('[data-feature-id]')?.dataset.featureId ?? null
    builder.beginGesture()
  },
  onGestureEnd() {
    builder.endGesture()
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => (highlightId.value = null), 600)
  },
})
onBeforeUnmount(() => {
  if (highlightTimer) clearTimeout(highlightTimer)
})

const viewportRef = ref<InstanceType<typeof PartBuilderViewport> | null>(null)
const pinsTableRef = ref<HTMLElement | null>(null)
const startError = ref<string | null>(null)
const existingPartId = ref('uno')

const d = computed(() => builder.draft)
const isEditing = computed(() => !!d.value?.editingId)
const libraryParts = listLibraryParts()

const FEATURE_KINDS: { kind: SpecFeatureKind; label: string }[] = [
  { kind: 'header', label: 'Header' },
  { kind: 'chip', label: 'Chip' },
  { kind: 'usb', label: 'USB' },
  { kind: 'button', label: 'Button' },
  { kind: 'potentiometer', label: 'Potentiometer' },
  { kind: 'led', label: 'LED' },
  { kind: 'label', label: 'Label' },
  { kind: 'crystal', label: 'Crystal' },
  { kind: 'dc_jack', label: 'DC jack' },
  { kind: 'screw_terminal', label: 'Screw terminal' },
  { kind: 'box', label: 'Box' },
  { kind: 'cylinder', label: 'Cylinder' },
]
const FEATURE_LABEL = Object.fromEntries(FEATURE_KINDS.map((k) => [k.kind, k.label])) as Record<
  SpecFeatureKind,
  string
>

const inputCls =
  'h-8 w-full min-w-0 rounded-md border border-skema-border bg-skema-panel px-2 text-[13px] text-skema-text focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15'
const labelCls = 'text-xs font-medium text-skema-muted'
const sectionCls = 'space-y-2.5 border-b border-skema-border px-4 py-3.5'
const h2Cls = 'text-[13.5px] font-semibold text-skema-text'
const smallBtnCls =
  'inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] font-medium text-skema-text transition-colors hover:bg-skema-subtle disabled:opacity-50'

const showScriptHelp = ref(false)

const behaviourMode = computed({
  get: () => d.value?.behaviour.kind ?? 'none',
  set: (kind: string) => {
    if (kind === 'none') builder.setBehaviour({ kind: 'none' })
    else if (kind === 'based_on')
      builder.setBehaviour({ kind: 'based_on', partId: BASED_ON_PART_IDS[0] ?? 'uno' })
    else if (kind === 'template')
      builder.setBehaviour({ kind: 'template', template: 'digital_out' })
    else if (kind === 'script') builder.setBehaviour({ kind: 'script' })
  },
})

const previewPins = computed(() =>
  (d.value?.pins ?? [])
    .filter((p) => p.position3d)
    .map((p) => ({ id: p.id, position: p.position3d as Vec3 })),
)

const badge = computed(() =>
  d.value ? customPartBadge({ origin: d.value.origin, verified: d.value.verified }) : null,
)

const pickingControl = computed(() =>
  d.value?.controls.find((c) => c.id === builder.pickingControlId),
)
/** The selected control's place, outlined in the preview. */
const controlSpot = computed(() => {
  const c = d.value?.controls.find((x) => x.id === builder.selectedControlId)
  if (!c || !('spot' in c) || !c.spot) return null
  if (d.value!.modelSource === 'spec' && c.spot.featureId) {
    return featureSpot(d.value!.spec, c.spot.featureId)
  }
  return c.spot
})
const pickMessage = ref('')
watch(
  () => builder.pickingControlId,
  () => (pickMessage.value = ''),
)

const hintText = computed(() => {
  if (!d.value) return ''
  if (pickMessage.value) return pickMessage.value
  if (pickingControl.value) {
    return d.value.modelSource === 'spec'
      ? `Click the item on the board for ${pickingControl.value.label}`
      : `Click on the model where ${pickingControl.value.label} is`
  }
  if (d.value.modelSource === 'glb') {
    if (builder.placingPinId) return `Click on the model to place pin ${builder.placingPinId}`
    return 'Pick "Place" next to a pin, then click on the model'
  }
  return 'Click a header pin to name it in the Pins table'
})

function num(ev: Event): number | undefined {
  const raw = (ev.target as HTMLInputElement).value.trim()
  if (raw === '') return undefined
  const v = Number(raw)
  return Number.isFinite(v) ? v : undefined
}

function str(ev: Event): string {
  return (ev.target as HTMLInputElement).value
}

function setFeatureNum(index: number, key: string, ev: Event, integer = false) {
  const v = num(ev)
  if (v === undefined) return
  builder.updateFeature(index, { [key]: integer ? Math.round(v) : v } as Partial<SpecFeature>)
}

function setFeatureStr(index: number, key: string, ev: Event) {
  builder.updateFeature(index, { [key]: str(ev) } as Partial<SpecFeature>)
}

function setBodyNum(key: 'widthMm' | 'depthMm' | 'thicknessMm' | 'cornerRadiusMm', ev: Event) {
  const v = num(ev)
  if (v !== undefined && d.value) d.value.spec.body[key] = v
}

function addHole() {
  d.value?.spec.body.holes.push({ xMm: 0, yMm: 0, diameterMm: 3 })
}

function setHoleNum(i: number, key: 'xMm' | 'yMm' | 'diameterMm', ev: Event) {
  const v = num(ev)
  const hole = d.value?.spec.body.holes[i]
  if (v !== undefined && hole) hole[key] = v
}

function setPinVoltage(index: number, ev: Event) {
  builder.updatePin(index, { voltage: num(ev) })
}

async function startFrom(kind: 'blank' | 'existing' | 'spec' | 'package') {
  startError.value = null
  if (kind === 'blank') {
    startError.value = await builder.open({ kind: 'blank' })
  } else if (kind === 'existing') {
    startError.value = await builder.open({ kind: 'existing', partId: existingPartId.value })
  } else if (kind === 'spec') {
    const picked = await pickSpecFile(platform)
    if (!picked) return
    startError.value = picked.ok
      ? await builder.open({
          kind: 'specFile',
          raw: picked.value.raw,
          fileName: picked.value.fileName,
        })
      : picked.error
  } else {
    const picked = await pickSkemaPartFile(platform)
    if (!picked) return
    startError.value = picked.ok
      ? await builder.open({ kind: 'package', pkg: picked.value })
      : picked.error
  }
}

async function onUseOwnGlb() {
  startError.value = null
  const picked = await pickGlbFile(platform)
  if (!picked) return
  if (!picked.ok) {
    startError.value = picked.error
    return
  }
  startError.value = await builder.useOwnGlb(picked.value.bytes, picked.value.fileName)
}

function onPinClick(pinId: string) {
  builder.selectedPinId = pinId
  void nextTick(() => {
    pinsTableRef.value
      ?.querySelector<HTMLInputElement>(
        `[data-pin-row="${CSS.escape(pinId)}"] input[data-col="label"]`,
      )
      ?.focus()
  })
}

function onModelPick(point: Vec3) {
  if (builder.pickingControlId) {
    const placed = builder.pickControlSpot(point)
    if (!placed) pickMessage.value = 'That is the bare board. Click a button, box or other item.'
    return
  }
  builder.placePinAt(point)
}

async function onSave() {
  const thumb = (await viewportRef.value?.capture()) ?? null
  await builder.save(platform, thumb)
}

function onKeydown(ev: KeyboardEvent) {
  const key = ev.key.toLowerCase()
  if ((ev.ctrlKey || ev.metaKey) && (key === 'z' || key === 'y')) {
    const t = ev.target as HTMLElement
    const typing =
      t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')
    if (!typing) {
      ev.preventDefault()
      if (key === 'y' || ev.shiftKey) builder.redo()
      else builder.undo()
      return
    }
  }
  if (ev.key === 'Escape' && (builder.placingPinId || builder.pickingControlId)) {
    builder.startPlacingPin(null)
    ev.stopPropagation()
  }
}

watch(
  () => builder.isOpen,
  (open) => {
    if (open) startError.value = null
  },
)
</script>

<template>
  <div
    v-if="builder.isOpen && d"
    ref="dialogRef"
    role="dialog"
    aria-label="Part builder"
    data-scrub-root
    class="fixed inset-0 z-50 flex flex-col bg-skema-app text-skema-text"
    @keydown="onKeydown"
  >
    <!-- Top bar -->
    <header
      class="flex h-12 shrink-0 items-center justify-between border-b border-skema-border bg-skema-panel px-4"
    >
      <div class="flex min-w-0 items-center gap-3">
        <h1 class="truncate text-sm font-semibold">
          {{ d.name.trim() || 'New part' }}
        </h1>
        <span
          v-if="badge"
          :class="[
            'shrink-0 rounded px-1.5 py-0.5 text-xs font-medium',
            d.origin === 'ai'
              ? 'bg-status-warn/15 text-status-warn'
              : 'bg-skema-subtle text-skema-muted',
          ]"
        >
          {{ badge }}
        </span>
        <span
          class="shrink-0 rounded bg-skema-subtle px-2 py-0.5 tabular-nums text-xs text-skema-muted"
        >
          {{ d.pins.length }} pins, {{ builder.triangleCount.toLocaleString() }} triangles
        </span>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex h-8 items-center justify-center rounded-full border border-skema-border bg-skema-panel px-3 text-xs font-medium hover:bg-skema-subtle"
          @click="builder.close()"
        >
          Cancel
        </button>
        <button
          type="button"
          :disabled="!builder.canSave"
          :title="builder.canSave ? 'Save to My parts' : 'Fix the checklist first'"
          class="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-medium text-on-ink hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
          @click="void onSave()"
        >
          <IconSpinner v-if="builder.isSaving" class="size-4 animate-spin" />
          Save
        </button>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 overflow-hidden">
      <!-- Left: form -->
      <div class="flex w-[440px] shrink-0 flex-col border-r border-skema-border bg-skema-panel">
        <div class="min-h-0 flex-1 overflow-y-auto">
          <div
            v-if="startError || builder.saveError || builder.notice"
            class="space-y-1.5 border-b border-skema-border px-4 py-2.5"
          >
            <p v-if="startError" class="flex gap-1.5 text-xs text-status-error">
              <IconError class="mt-0.5 size-4 shrink-0" />{{ startError }}
            </p>
            <p v-if="builder.saveError" class="flex gap-1.5 text-xs text-status-error">
              <IconError class="mt-0.5 size-4 shrink-0" />{{ builder.saveError }}
            </p>
            <p v-if="builder.notice" class="text-xs text-skema-muted">{{ builder.notice }}</p>
          </div>

          <!-- Start from -->
          <section v-if="!isEditing" :class="sectionCls">
            <h2 :class="h2Cls">Start from</h2>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" :class="smallBtnCls" @click="void startFrom('blank')">
                Blank
              </button>
              <div class="flex items-center gap-1">
                <select
                  v-model="existingPartId"
                  aria-label="Existing part"
                  :class="[inputCls, 'w-40']"
                >
                  <option v-for="p in libraryParts" :key="p.id" :value="p.id">
                    {{ p.displayName }}
                  </option>
                </select>
                <button
                  type="button"
                  :class="smallBtnCls"
                  :disabled="builder.isPreparingModel"
                  @click="void startFrom('existing')"
                >
                  Based on this
                </button>
              </div>
              <button type="button" :class="smallBtnCls" @click="void startFrom('spec')">
                <IconFileCode class="size-4" /> Open spec file…
              </button>
              <button type="button" :class="smallBtnCls" @click="void startFrom('package')">
                <IconFileUp class="size-4" /> Import .skemapart…
              </button>
            </div>
          </section>

          <!-- Info -->
          <section :class="sectionCls">
            <h2 :class="h2Cls">Info</h2>
            <label class="block space-y-1">
              <span :class="labelCls">Name</span>
              <input
                v-model="d.name"
                type="text"
                maxlength="100"
                :class="inputCls"
                placeholder="gizDuino X"
              />
            </label>
            <label class="block space-y-1">
              <span :class="labelCls">Category</span>
              <select v-model="d.category" :class="inputCls">
                <option v-for="c in BUILDER_CATEGORIES" :key="c" :value="c">
                  {{ c[0]!.toUpperCase() + c.slice(1) }}
                </option>
              </select>
            </label>
            <label class="block space-y-1">
              <span :class="labelCls">Description</span>
              <textarea
                v-model="d.description"
                rows="2"
                maxlength="500"
                :class="[inputCls, 'h-auto py-1.5']"
              />
            </label>
            <label class="block space-y-1">
              <span :class="labelCls">Source / datasheet link</span>
              <input v-model="d.datasheet" type="url" :class="inputCls" placeholder="https://…" />
            </label>
          </section>

          <!-- Body -->
          <section :class="sectionCls">
            <div class="flex items-center justify-between">
              <h2 :class="h2Cls">Body</h2>
              <button
                type="button"
                :class="smallBtnCls"
                :disabled="builder.isPreparingModel"
                @click="void onUseOwnGlb()"
              >
                <IconSpinner v-if="builder.isPreparingModel" class="size-4 animate-spin" />
                <IconUpload v-else class="size-4" />
                Use my own .glb
              </button>
            </div>

            <template v-if="d.modelSource === 'glb'">
              <p class="text-xs text-skema-text">
                Using <span class="font-medium">{{ d.userGlbName ?? 'a model' }}</span> ({{
                  d.userGlbTriangles.toLocaleString()
                }}
                triangles). Place each pin on the model.
              </p>
              <button type="button" :class="smallBtnCls" @click="builder.setModelSource('spec')">
                <IconModel class="size-4" /> Build the board instead
              </button>
            </template>

            <template v-else>
              <div class="grid grid-cols-3 gap-2">
                <label class="space-y-1">
                  <span :class="labelCls">Width mm</span>
                  <input
                    type="number"
                    step="0.1"
                    :value="d.spec.body.widthMm"
                    :class="inputCls"
                    @change="setBodyNum('widthMm', $event)"
                  />
                </label>
                <label class="space-y-1">
                  <span :class="labelCls">Depth mm</span>
                  <input
                    type="number"
                    step="0.1"
                    :value="d.spec.body.depthMm"
                    :class="inputCls"
                    @change="setBodyNum('depthMm', $event)"
                  />
                </label>
                <label class="space-y-1">
                  <span :class="labelCls">Thickness mm</span>
                  <input
                    type="number"
                    step="0.1"
                    :value="d.spec.body.thicknessMm"
                    :class="inputCls"
                    @change="setBodyNum('thicknessMm', $event)"
                  />
                </label>
                <label class="space-y-1">
                  <span :class="labelCls">Colour</span>
                  <input v-model="d.spec.body.color" type="color" :class="[inputCls, 'p-0.5']" />
                </label>
                <label class="space-y-1">
                  <span :class="labelCls">Corner radius mm</span>
                  <input
                    type="number"
                    step="0.5"
                    :value="d.spec.body.cornerRadiusMm"
                    :class="inputCls"
                    @change="setBodyNum('cornerRadiusMm', $event)"
                  />
                </label>
              </div>
              <div class="space-y-1.5">
                <div class="flex items-center justify-between">
                  <span :class="labelCls">Holes ({{ d.spec.body.holes.length }})</span>
                  <button type="button" :class="smallBtnCls" @click="addHole">
                    <IconPlus class="size-3.5" /> Hole
                  </button>
                </div>
                <div
                  v-for="(hole, i) in d.spec.body.holes"
                  :key="i"
                  class="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-1.5"
                >
                  <input
                    type="number"
                    step="0.1"
                    :value="hole.xMm"
                    :class="inputCls"
                    aria-label="Hole X mm"
                    @change="setHoleNum(i, 'xMm', $event)"
                  />
                  <input
                    type="number"
                    step="0.1"
                    :value="hole.yMm"
                    :class="inputCls"
                    aria-label="Hole Y mm"
                    @change="setHoleNum(i, 'yMm', $event)"
                  />
                  <input
                    type="number"
                    step="0.1"
                    :value="hole.diameterMm"
                    :class="inputCls"
                    aria-label="Hole diameter mm"
                    @change="setHoleNum(i, 'diameterMm', $event)"
                  />
                  <button
                    type="button"
                    aria-label="Remove hole"
                    class="p-1 text-skema-muted hover:text-status-error"
                    @click="d.spec.body.holes.splice(i, 1)"
                  >
                    <IconTrash class="size-4" />
                  </button>
                </div>
              </div>
            </template>
          </section>

          <!-- Parts on the board -->
          <section v-if="d.modelSource === 'spec'" :class="sectionCls">
            <div class="flex items-center justify-between">
              <h2 :class="h2Cls">Parts on the board ({{ d.spec.features.length }})</h2>
              <DropdownMenu>
                <DropdownMenuTrigger as-child>
                  <button type="button" :class="smallBtnCls">
                    <IconPlus class="size-3.5" /> Add
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" class="min-w-40">
                  <DropdownMenuItem
                    v-for="k in FEATURE_KINDS"
                    :key="k.kind"
                    @select="builder.addFeature(k.kind)"
                  >
                    {{ k.label }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <p v-if="d.spec.features.length === 0" class="text-xs text-skema-muted">
              Add a header, chip, USB, button, LED, label… Positions are in mm from the board
              centre.
            </p>
            <div
              v-for="(f, i) in d.spec.features"
              :key="i"
              :data-feature-id="f.id"
              class="space-y-1.5 rounded-md border border-skema-border bg-skema-subtle/40 p-2"
            >
              <div class="flex items-center gap-1.5">
                <span class="w-20 shrink-0 text-xs font-semibold">{{ FEATURE_LABEL[f.kind] }}</span>
                <input
                  :value="f.id"
                  :class="inputCls"
                  aria-label="Id"
                  @change="setFeatureStr(i, 'id', $event)"
                />
                <button
                  type="button"
                  aria-label="Remove"
                  class="p-1 text-skema-muted hover:text-status-error"
                  @click="builder.removeFeature(i)"
                >
                  <IconTrash class="size-4" />
                </button>
              </div>
              <div class="grid grid-cols-3 gap-1.5">
                <label class="space-y-0.5"
                  ><span :class="labelCls">X mm</span>
                  <input
                    type="number"
                    step="0.1"
                    :value="f.xMm"
                    :class="inputCls"
                    @change="setFeatureNum(i, 'xMm', $event)"
                /></label>
                <label class="space-y-0.5"
                  ><span :class="labelCls">Y mm</span>
                  <input
                    type="number"
                    step="0.1"
                    :value="f.yMm"
                    :class="inputCls"
                    @change="setFeatureNum(i, 'yMm', $event)"
                /></label>
                <label class="space-y-0.5"
                  ><span :class="labelCls">Rotate °</span>
                  <input
                    type="number"
                    step="90"
                    :value="f.rotationDeg"
                    :class="inputCls"
                    @change="setFeatureNum(i, 'rotationDeg', $event)"
                /></label>

                <template v-if="f.kind === 'header'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Pins per row</span>
                    <input
                      type="number"
                      min="1"
                      max="60"
                      :value="f.cols"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'cols', $event, true)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Rows</span>
                    <input
                      type="number"
                      min="1"
                      max="4"
                      :value="f.rows"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'rows', $event, true)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Type</span>
                    <select
                      :value="f.gender"
                      :class="inputCls"
                      @change="setFeatureStr(i, 'gender', $event)"
                    >
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                    </select></label
                  >
                </template>
                <template v-else-if="f.kind === 'chip'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Package</span>
                    <select
                      :value="f.package"
                      :class="inputCls"
                      @change="setFeatureStr(i, 'package', $event)"
                    >
                      <option value="dip">DIP</option>
                      <option value="soic">SOIC</option>
                      <option value="qfp">QFP</option>
                      <option value="qfn">QFN</option>
                    </select></label
                  >
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Width mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.widthMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'widthMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Depth mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.depthMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'depthMm', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'usb'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Type</span>
                    <select
                      :value="f.type"
                      :class="inputCls"
                      @change="setFeatureStr(i, 'type', $event)"
                    >
                      <option value="micro">Micro</option>
                      <option value="mini">Mini</option>
                      <option value="c">USB-C</option>
                      <option value="b">USB-B</option>
                    </select></label
                  >
                </template>
                <template v-else-if="f.kind === 'button'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Size mm</span>
                    <input
                      type="number"
                      step="0.5"
                      :value="f.sizeMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'sizeMm', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'potentiometer'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Type</span>
                    <select
                      :value="f.style"
                      :class="inputCls"
                      @change="setFeatureStr(i, 'style', $event)"
                    >
                      <option value="screw">Small screw</option>
                      <option value="knob">Knob</option>
                    </select></label
                  >
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Size mm</span>
                    <input
                      type="number"
                      step="0.5"
                      :value="f.sizeMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'sizeMm', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'led'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Colour</span>
                    <input
                      type="color"
                      :value="f.color"
                      :class="[inputCls, 'p-0.5']"
                      @input="setFeatureStr(i, 'color', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Size mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.sizeMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'sizeMm', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'screw_terminal'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Positions</span>
                    <input
                      type="number"
                      min="2"
                      max="12"
                      :value="f.count"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'count', $event, true)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Pitch mm</span>
                    <input
                      type="number"
                      step="0.01"
                      :value="f.pitchMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'pitchMm', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'box'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Width mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.widthMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'widthMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Depth mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.depthMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'depthMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Height mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.heightMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'heightMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Colour</span>
                    <input
                      type="color"
                      :value="f.color"
                      :class="[inputCls, 'p-0.5']"
                      @input="setFeatureStr(i, 'color', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'cylinder'">
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Diameter mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.diameterMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'diameterMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Height mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.heightMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'heightMm', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Colour</span>
                    <input
                      type="color"
                      :value="f.color"
                      :class="[inputCls, 'p-0.5']"
                      @input="setFeatureStr(i, 'color', $event)"
                  /></label>
                </template>
                <template v-else-if="f.kind === 'label'">
                  <label class="col-span-2 space-y-0.5"
                    ><span :class="labelCls">Text</span>
                    <input
                      :value="f.text"
                      maxlength="40"
                      :class="inputCls"
                      @change="setFeatureStr(i, 'text', $event)"
                  /></label>
                  <label class="space-y-0.5"
                    ><span :class="labelCls">Size mm</span>
                    <input
                      type="number"
                      step="0.1"
                      :value="f.sizeMm"
                      :class="inputCls"
                      @change="setFeatureNum(i, 'sizeMm', $event)"
                  /></label>
                </template>
              </div>
            </div>
          </section>

          <!-- Pins -->
          <section :class="sectionCls">
            <div class="flex items-center justify-between">
              <h2 :class="h2Cls">Pins ({{ d.pins.length }})</h2>
              <button
                v-if="d.modelSource === 'glb'"
                type="button"
                :class="smallBtnCls"
                @click="builder.addPin()"
              >
                <IconPlus class="size-3.5" /> Pin
              </button>
            </div>
            <p v-if="d.pins.length === 0" class="text-xs text-skema-muted">
              {{
                d.modelSource === 'spec'
                  ? 'Pins come from headers and screw terminals.'
                  : 'Add pins, then place them on the model.'
              }}
            </p>
            <div v-else ref="pinsTableRef" class="space-y-1">
              <div class="grid grid-cols-[1fr_1fr_88px_56px_auto] gap-1 px-0.5" :class="labelCls">
                <span>Id</span><span>Label</span><span>Type</span><span>Volts</span
                ><span class="w-12" />
              </div>
              <div
                v-for="(pin, i) in d.pins"
                :key="i"
                :data-pin-row="pin.id"
                :class="[
                  'grid grid-cols-[1fr_1fr_88px_56px_auto] items-center gap-1 rounded px-0.5',
                  builder.selectedPinId === pin.id && 'bg-brand-subtle/50',
                ]"
                @click="builder.selectedPinId = pin.id"
              >
                <input
                  :value="pin.id"
                  :class="inputCls"
                  aria-label="Pin id"
                  @change="builder.updatePin(i, { id: ($event.target as HTMLInputElement).value })"
                />
                <input
                  data-col="label"
                  :value="pin.label"
                  :class="inputCls"
                  aria-label="Pin label"
                  @change="
                    builder.updatePin(i, { label: ($event.target as HTMLInputElement).value })
                  "
                />
                <select
                  :value="pin.type"
                  :class="inputCls"
                  aria-label="Pin type"
                  @change="
                    builder.updatePin(i, { type: ($event.target as HTMLSelectElement).value })
                  "
                >
                  <option v-for="t in BUILDER_PIN_TYPES" :key="t" :value="t">{{ t }}</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  :value="pin.voltage ?? ''"
                  :class="[
                    inputCls,
                    pinNeedsVoltage(pin.type) && pin.voltage === undefined && 'border-status-warn',
                  ]"
                  aria-label="Pin voltage"
                  @change="setPinVoltage(i, $event)"
                />
                <div class="flex w-12 items-center justify-end gap-0.5">
                  <template v-if="d.modelSource === 'glb'">
                    <button
                      type="button"
                      :title="pin.position3d ? 'Placed. Click to move it.' : 'Place on the model'"
                      :class="[
                        'rounded p-1',
                        builder.placingPinId === pin.id
                          ? 'bg-brand text-on-ink'
                          : pin.position3d
                            ? 'text-status-run hover:bg-skema-subtle'
                            : 'text-status-warn hover:bg-skema-subtle',
                      ]"
                      @click.stop="
                        builder.startPlacingPin(builder.placingPinId === pin.id ? null : pin.id)
                      "
                    >
                      <IconTarget class="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Remove pin"
                      class="rounded p-1 text-skema-muted hover:text-status-error"
                      @click.stop="builder.removePin(i)"
                    >
                      <IconTrash class="size-4" />
                    </button>
                  </template>
                </div>
              </div>
            </div>
          </section>

          <ControlsSection />

          <!-- Behaviour -->
          <section :class="[sectionCls, 'border-b-0']">
            <h2 :class="h2Cls">Behaviour</h2>
            <select v-model="behaviourMode" :class="inputCls" aria-label="Behaviour">
              <option value="none">None (looks only)</option>
              <option value="based_on">Based on an existing part</option>
              <option value="template">Template</option>
              <option value="script">Script (JavaScript, runs in the simulation)</option>
            </select>
            <select
              v-if="d.behaviour.kind === 'based_on'"
              :value="d.behaviour.partId"
              :class="inputCls"
              aria-label="Based on"
              @change="
                builder.setBehaviour({
                  kind: 'based_on',
                  partId: ($event.target as HTMLSelectElement).value,
                })
              "
            >
              <option v-for="id in BASED_ON_PART_IDS" :key="id" :value="id">
                {{ partCatalog.get(id)?.name ?? id }}
              </option>
            </select>
            <select
              v-else-if="d.behaviour.kind === 'template'"
              :value="d.behaviour.template"
              :class="inputCls"
              aria-label="Template"
              @change="
                builder.setBehaviour({
                  kind: 'template',
                  template: ($event.target as HTMLSelectElement)
                    .value as (typeof BEHAVIOUR_TEMPLATES)[number],
                })
              "
            >
              <option v-for="t in BEHAVIOUR_TEMPLATES" :key="t" :value="t">
                {{ BEHAVIOUR_TEMPLATE_LABELS[t] }}
              </option>
            </select>
            <div v-else-if="d.behaviour.kind === 'script'" class="flex flex-col gap-2">
              <div
                class="h-56 min-h-32 resize-y overflow-hidden rounded-md border border-skema-border"
              >
                <MonacoCodeEditor
                  :model-value="d.behaviourScript ?? ''"
                  language="javascript"
                  @update:model-value="builder.setBehaviourScript"
                />
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  :class="inputCls"
                  class="w-auto cursor-pointer px-3"
                  :disabled="builder.scriptCheck.status === 'running'"
                  @click="builder.testScriptNow()"
                >
                  Test
                </button>
                <button
                  type="button"
                  class="cursor-pointer text-xs text-skema-muted underline"
                  @click="showScriptHelp = !showScriptHelp"
                >
                  How behaviour scripts work
                </button>
              </div>
              <p
                v-if="builder.scriptResultLine"
                :class="[
                  'text-xs',
                  builder.scriptCheck.status === 'failed'
                    ? 'text-status-error'
                    : builder.scriptCheck.status === 'passed'
                      ? 'text-status-run'
                      : 'text-skema-muted',
                ]"
                data-testid="script-result"
              >
                {{ builder.scriptResultLine }}
              </p>
              <table
                v-if="
                  builder.scriptCheck.status === 'passed' &&
                  (builder.scriptCheck.summary?.reads.length ||
                    builder.scriptCheck.summary?.drives.length ||
                    builder.scriptCheck.summary?.controls?.length)
                "
                class="w-full text-left text-xs"
                data-testid="script-summary"
              >
                <thead>
                  <tr class="text-skema-muted">
                    <th class="font-normal">Pin</th>
                    <th class="font-normal">What the script did</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="pin in builder.scriptCheck.summary?.reads" :key="'r' + pin">
                    <td class="tabular-nums">{{ pin }}</td>
                    <td>read</td>
                  </tr>
                  <tr v-for="id in builder.scriptCheck.summary?.controls" :key="'c' + id">
                    <td class="tabular-nums">{{ id }}</td>
                    <td>used this control</td>
                  </tr>
                  <tr v-for="drive in builder.scriptCheck.summary?.drives" :key="'d' + drive.pin">
                    <td class="tabular-nums">{{ drive.pin }}</td>
                    <td>drove ({{ drive.value }})</td>
                  </tr>
                </tbody>
              </table>
              <p v-if="showScriptHelp" class="text-xs text-skema-muted">
                The script defines <code>module.exports = { create(ctx) {…} }</code>. create()
                returns <code>{ step(inputs), reset() }</code>. step() gets the pins' levels and
                returns <code>pinDrives</code> (output_high, output_low, input, input_pullup) and
                <code>analogVoltages</code> (0 to 50 V). It runs about every 5 ms of simulated time
                in a sandbox: no network, no storage, no screen, 100 ms limit per step.
                <code>Math.random</code> is seeded and <code>Date.now()</code> is the simulated
                clock, so the result is the same every run. If it fails while simulating, only this
                part shows "Script stopped". Controls are in <code>inputs.controls</code> by their
                id, for example <code>if (inputs.controls.up) {…}</code>.
              </p>
            </div>
          </section>
        </div>
      </div>

      <!-- Right: live 3D preview -->
      <div class="relative min-h-0 min-w-0 flex-1 bg-skema-viewport">
        <PartBuilderViewport
          ref="viewportRef"
          :dark="themeStore.dark"
          :glb-bytes="builder.previewGlb"
          :pins="previewPins"
          :selected-pin-id="builder.selectedPinId"
          :highlight-id="highlightId"
          :spot="controlSpot"
          :pick-mode="
            pickingControl || (d.modelSource === 'glb' && builder.placingPinId) ? 'place' : 'none'
          "
          @model-pick="onModelPick"
          @pin-click="onPinClick"
        />
        <div
          class="pointer-events-none absolute top-3 left-3 rounded-lg bg-skema-inverse/90 px-2.5 py-1 text-xs font-medium text-on-ink shadow-sm"
        >
          {{ hintText }}
        </div>
        <div
          v-if="builder.isBuilding || builder.isPreparingModel"
          class="pointer-events-none absolute top-3 right-3 flex items-center gap-1.5 rounded-lg bg-skema-panel/90 px-2.5 py-1 text-xs text-skema-muted shadow-sm"
        >
          <IconSpinner class="size-3.5 animate-spin" />
          {{ builder.isPreparingModel ? 'Preparing model…' : 'Building…' }}
        </div>
        <p
          v-if="builder.buildError"
          class="absolute right-3 bottom-3 max-w-sm rounded-md bg-status-error/10 px-2.5 py-1.5 text-xs text-status-error"
        >
          {{ builder.buildError }}
        </p>
      </div>
    </div>

    <!-- Bottom: checklist -->
    <footer
      class="flex shrink-0 items-start justify-between gap-4 border-t border-skema-border bg-skema-panel px-4 py-2.5"
    >
      <div class="min-w-0 flex-1">
        <p
          v-if="builder.checklist.length === 0"
          class="flex items-center gap-1.5 text-xs font-medium text-status-run"
        >
          <IconSuccess class="size-4" /> Ready to save
        </p>
        <ul v-else class="flex flex-wrap gap-x-4 gap-y-1" aria-label="Still to fix">
          <li
            v-for="issue in builder.checklist"
            :key="issue"
            class="flex items-center gap-1.5 text-xs text-skema-text"
          >
            <span class="size-1.5 shrink-0 rounded-full bg-status-error" aria-hidden="true" />
            {{ issue }}
          </li>
        </ul>
      </div>
      <label class="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium">
        <input v-model="d.verified" type="checkbox" class="size-3.5 accent-brand" />
        I checked this part
      </label>
    </footer>
  </div>
</template>

<style>
/* Number fields: drag the label sideways to change the value (useNumberScrub). */
[data-scrub-root] label:has(> input[type='number']) > span:first-child {
  cursor: ew-resize;
  user-select: none;
}
</style>
