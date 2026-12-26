<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { IconWarning, IconSuccess, IconSpinner, IconRotate, IconSliders } from '@/icons'
import type { ModelRole } from '@skema/project-format'
import {
  computePreviewSizeM,
  detectModelFormat,
  formatDimensionsMetres,
  formatNeedsUnitsPrompt,
  runModelImportInWorker,
  type ImportUnitScale,
  type ModelImportResult,
  type Vec3,
} from '@skema/scene'
import { usePlatform } from '@skema/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  buildSceneModelFromImport,
  saveModelSidecarIfPossible,
} from '@/services/modelImportService'
import { focusMovingObject } from '@/services/movingObjectView'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'

const platform = usePlatform()
const editorStore = useEditorStore()
const projectStore = useProjectStore()

const isOpen = computed(() => editorStore.pendingModelImport !== null)
/** The file becomes a moving object instead of scenery (Moving Objects v1, section D). */
const asMovingObject = computed(() => editorStore.movingImport !== null)
const pendingFile = computed(() => editorStore.pendingModelImport)

const isConverting = ref(false)
const progressPercent = ref(0)
const progressMessage = ref('')
const errorMessage = ref<string | null>(null)
const importResult = ref<ModelImportResult | null>(null)

const unitScale = ref<ImportUnitScale>('mm')
const extraScale = ref(1)
const orientationDeg = ref<Vec3>([0, 0, 0])
const selectedRole = ref<ModelRole>('room')

let runSeq = 0

const needsUnits = computed(() => {
  const file = pendingFile.value
  if (!file) return false
  const fmt = detectModelFormat(file.fileName)
  return fmt ? formatNeedsUnitsPrompt(fmt) : false
})

const livePreviewDimensions = computed(() => {
  if (!importResult.value) return null
  const preview = computePreviewSizeM(importResult.value.rawSize, unitScale.value, extraScale.value)
  return formatDimensionsMetres(preview)
})

async function runConversion() {
  const file = pendingFile.value
  if (!file) return
  const seq = ++runSeq
  isConverting.value = true
  errorMessage.value = null
  progressPercent.value = 8
  progressMessage.value = 'Starting worker…'

  try {
    const res = await runModelImportInWorker({
      fileName: file.fileName,
      bytes: file.bytes,
      unitScale: needsUnits.value ? unitScale.value : 'm',
      extraScale: extraScale.value,
      orientationDeg: orientationDeg.value,
      compress: true,
      onProgress(_stage, percent, message) {
        if (seq !== runSeq) return
        progressPercent.value = percent
        progressMessage.value = message
      },
    })
    if (seq !== runSeq) return
    importResult.value = res
    selectedRole.value = res.suggestedRole
  } catch (err) {
    if (seq !== runSeq) return
    importResult.value = null
    errorMessage.value = err instanceof Error ? err.message : String(err)
  } finally {
    if (seq === runSeq) {
      isConverting.value = false
    }
  }
}

watch(pendingFile, (file) => {
  if (!file) {
    runSeq++
    importResult.value = null
    errorMessage.value = null
    return
  }
  const fmt = detectModelFormat(file.fileName)
  unitScale.value = fmt && formatNeedsUnitsPrompt(fmt) ? 'mm' : 'm'
  extraScale.value = 1
  orientationDeg.value = [0, 0, 0]
  void runConversion()
})

function onSelectUnits(next: ImportUnitScale) {
  if (unitScale.value === next) return
  unitScale.value = next
  void runConversion()
}

function toggleZUpToYUp() {
  const curX = orientationDeg.value[0]
  orientationDeg.value = [curX === -90 ? 0 : -90, orientationDeg.value[1], orientationDeg.value[2]]
  void runConversion()
}

function rotateY90() {
  orientationDeg.value = [
    orientationDeg.value[0],
    (orientationDeg.value[1] + 90) % 360,
    orientationDeg.value[2],
  ]
  void runConversion()
}

function onScaleChange(raw: string) {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return
  extraScale.value = n
  void runConversion()
}

function finishMovingImport() {
  const res = importResult.value
  const file = pendingFile.value
  if (!res || !file) return
  const model = buildSceneModelFromImport({
    result: res,
    existingModels: projectStore.project.scene.models ?? [],
    sourcePath: file.sourcePath,
    role: 'obstacle',
    orientationDeg: orientationDeg.value,
  })
  const existingId = editorStore.movingImport?.id ?? null
  const id = existingId ?? crypto.randomUUID()
  projectStore.run('batch', {
    steps: [
      { name: 'add_model', input: model },
      existingId
        ? { name: 'update_moving_object', input: { id, kind: 'model', modelId: model.id } }
        : {
            name: 'add_moving_object',
            input: { id, kind: 'model', modelId: model.id, name: model.name },
          },
    ],
  })
  editorStore.closeModelImport()
  editorStore.openMovingObject(id)
  focusMovingObject(id)
}

async function finishImport(openSetup: boolean) {
  const res = importResult.value
  const file = pendingFile.value
  if (!res || !file) return

  const model = buildSceneModelFromImport({
    result: res,
    existingModels: projectStore.project.scene.models ?? [],
    sourcePath: file.sourcePath,
    role: selectedRole.value,
    orientationDeg: orientationDeg.value,
  })
  projectStore.run('add_model', model)
  void saveModelSidecarIfPossible(platform, model)

  editorStore.closeModelImport()
  editorStore.selectModel(model.id)
  if (openSetup) {
    editorStore.openModelSetup(model.id)
  } else {
    editorStore.openSide('selection')
  }
}

function onOpenChange(open: boolean) {
  if (!open) editorStore.closeModelImport()
}

const unitOptions: { value: ImportUnitScale; label: string }[] = [
  { value: 'mm', label: 'Millimetres' },
  { value: 'cm', label: 'Centimetres' },
  { value: 'm', label: 'Metres' },
  { value: 'in', label: 'Inches' },
]

const roleOptions: { value: ModelRole; label: string; hint: string }[] = [
  { value: 'room', label: 'Room', hint: 'Locked by default, walls block PIR & HC-SR04' },
  { value: 'obstacle', label: 'Obstacle', hint: 'Movable, blocks PIR & HC-SR04' },
  { value: 'prop', label: 'Prop', hint: 'Only for looks, sensors ignore it' },
]
</script>

<template>
  <Dialog :open="isOpen" @update:open="onOpenChange">
    <DialogContent class="max-w-lg">
      <DialogHeader>
        <DialogTitle>Import 3D model</DialogTitle>
        <DialogDescription v-if="pendingFile" class="tabular-nums text-xs">
          {{ pendingFile.fileName }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4 py-1">
        <!-- Conversion progress -->
        <div
          v-if="isConverting"
          class="space-y-2 rounded-lg border border-skema-border bg-skema-subtle/50 p-3"
        >
          <div class="flex items-center justify-between text-xs font-medium text-skema-text">
            <span class="flex items-center gap-2">
              <IconSpinner class="size-4 animate-spin text-brand" />
              {{ progressMessage || 'Converting model…' }}
            </span>
            <span class="tabular-nums text-skema-muted">{{ progressPercent }}%</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-skema-subtle">
            <div
              class="h-full rounded-full bg-brand transition-all duration-150"
              :style="{ width: `${progressPercent}%` }"
            />
          </div>
        </div>

        <!-- Error state -->
        <div
          v-if="errorMessage"
          role="alert"
          class="flex items-start gap-2 rounded-lg border border-status-error/40 bg-status-error/10 p-3 text-xs text-status-error"
        >
          <IconWarning class="mt-0.5 size-4 shrink-0" />
          <span>{{ errorMessage }}</span>
        </div>

        <!-- Units prompt for STL / OBJ (World and Custom Parts v1 C) -->
        <div
          v-if="needsUnits"
          class="space-y-2 rounded-lg border border-skema-border bg-skema-subtle/40 p-3"
        >
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-skema-text">Source units</span>
            <span v-if="livePreviewDimensions" class="tabular-nums text-xs font-medium text-brand">
              {{ livePreviewDimensions }}
            </span>
          </div>
          <div class="grid grid-cols-4 gap-1.5">
            <button
              v-for="opt in unitOptions"
              :key="opt.value"
              type="button"
              :aria-pressed="unitScale === opt.value"
              :class="[
                'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                unitScale === opt.value
                  ? 'border-brand bg-brand-subtle text-brand'
                  : 'border-skema-border bg-skema-panel text-skema-muted hover:bg-skema-subtle hover:text-skema-text',
              ]"
              @click="onSelectUnits(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <!-- Summary & warnings -->
        <template v-if="importResult && !isConverting">
          <div
            class="grid grid-cols-3 gap-2 rounded-lg border border-skema-border bg-skema-panel p-3"
          >
            <div>
              <div class="text-[13.5px] font-semibold text-skema-text">Size</div>
              <div class="mt-0.5 tabular-nums text-xs font-semibold text-skema-text">
                {{ formatDimensionsMetres(importResult.sizeM) }}
              </div>
            </div>
            <div>
              <div class="text-[13.5px] font-semibold text-skema-text">Triangles</div>
              <div class="mt-0.5 tabular-nums text-xs font-semibold text-skema-text">
                {{ importResult.triangleCount.toLocaleString() }}
              </div>
            </div>
            <div>
              <div class="text-[13.5px] font-semibold text-skema-text">Output</div>
              <div class="mt-0.5 flex items-center gap-1 text-xs font-medium text-status-run">
                <IconSuccess class="size-4 shrink-0" />
                <span>{{ importResult.compressed ? 'GLB, compressed' : 'GLB' }}</span>
              </div>
            </div>
          </div>

          <!-- Warnings -->
          <div v-if="importResult.warnings.length > 0" class="space-y-1.5">
            <div
              v-for="warn in importResult.warnings"
              :key="warn.code + warn.message"
              class="flex items-center gap-2 rounded-md border border-status-warn/40 bg-status-warn/10 px-2.5 py-1.5 text-xs text-status-warn"
            >
              <IconWarning class="size-4 shrink-0 text-status-warn" />
              <span>{{ warn.message }}</span>
            </div>
          </div>

          <!-- Role & orientation / scale -->
          <div class="space-y-2.5">
            <p v-if="asMovingObject" class="text-xs text-skema-muted">
              It moves towards its +Z side. Use Rotate 90° if the front of your model points another
              way.
            </p>
            <div v-else class="space-y-1">
              <span class="text-xs font-medium text-skema-text">Collider role</span>
              <div class="grid grid-cols-3 gap-1.5">
                <button
                  v-for="r in roleOptions"
                  :key="r.value"
                  type="button"
                  :title="r.hint"
                  :aria-pressed="selectedRole === r.value"
                  :class="[
                    'rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                    selectedRole === r.value
                      ? 'border-brand bg-brand-subtle text-brand'
                      : 'border-skema-border bg-skema-panel text-skema-muted hover:bg-skema-subtle hover:text-skema-text',
                  ]"
                  @click="selectedRole = r.value"
                >
                  {{ r.label }}
                </button>
              </div>
            </div>

            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  :aria-pressed="orientationDeg[0] === -90"
                  :class="[
                    'inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors',
                    orientationDeg[0] === -90
                      ? 'border-brand bg-brand-subtle text-brand'
                      : 'border-skema-border bg-skema-panel text-skema-text hover:bg-skema-subtle',
                  ]"
                  @click="toggleZUpToYUp"
                >
                  <IconRotate class="size-3.5" />
                  <span>Z-up → Y-up</span>
                </button>
                <button
                  type="button"
                  class="inline-flex h-8 items-center gap-1 rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] font-medium text-skema-text hover:bg-skema-subtle"
                  @click="rotateY90"
                >
                  <IconRotate class="size-3.5" />
                  <span>Rotate 90°</span>
                </button>
              </div>

              <label class="flex items-center gap-1.5 text-xs text-skema-muted">
                <span>Scale</span>
                <input
                  type="number"
                  min="0.01"
                  max="100"
                  step="0.1"
                  :value="extraScale"
                  aria-label="Extra scale multiplier"
                  class="h-8 w-18 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-right tabular-nums text-[13px] text-skema-text focus:border-brand focus:outline-none"
                  @change="onScaleChange(($event.target as HTMLInputElement).value)"
                />
              </label>
            </div>
          </div>
        </template>
      </div>

      <DialogFooter class="gap-2">
        <button
          type="button"
          class="inline-flex h-8 items-center justify-center rounded-full border border-skema-border bg-skema-panel px-3 text-xs font-medium text-skema-text hover:bg-skema-subtle"
          @click="editorStore.closeModelImport()"
        >
          Cancel
        </button>
        <button
          v-if="asMovingObject"
          type="button"
          :disabled="isConverting || !importResult"
          class="inline-flex h-8 items-center justify-center rounded-full bg-brand px-3.5 text-xs font-medium text-on-ink hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
          @click="finishMovingImport"
        >
          Add as moving object
        </button>
        <template v-else>
          <button
            type="button"
            :disabled="isConverting || !importResult"
            class="inline-flex h-8 items-center justify-center rounded-full border border-skema-border bg-skema-panel px-3 text-xs font-medium text-skema-text hover:bg-skema-subtle disabled:cursor-not-allowed disabled:opacity-50"
            @click="void finishImport(false)"
          >
            Place in scene
          </button>
          <button
            type="button"
            :disabled="isConverting || !importResult"
            class="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-brand px-3.5 text-xs font-medium text-on-ink hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="void finishImport(true)"
          >
            <IconSliders class="size-4" />
            <span>Import &amp; Set up…</span>
          </button>
        </template>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
