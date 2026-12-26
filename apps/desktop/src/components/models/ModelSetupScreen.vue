<script setup lang="ts">
import { useThemeStore } from '@/stores/theme'
import { computed, ref, watch } from 'vue'
import { IconModel, IconRoom, IconLayers, IconPin, IconPlus, IconSliders, IconTrash } from '@/icons'
import type {
  EnvironmentZoneRecord,
  ModelMountPoint,
  ModelMovingPart,
  ModelRole,
  ModelSetup,
  ModelSurfaceAssignment,
  SceneModel,
  SurfaceMaterialKind,
} from '@skema/project-format'
import {
  formatDimensionsMetres,
  ModelSetupViewport,
  type Vec3,
  type ViewportZoneItem,
} from '@skema/scene'
import { usePlatform } from '@skema/ui'
import { Switch } from '@/components/ui/switch'
import { saveModelSidecarIfPossible } from '@/services/modelImportService'
import { createDefaultZonePayload } from '@/services/worldService'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'

type SetupTool = 'general' | 'surfaces' | 'zones' | 'mounts' | 'moving'

const platform = usePlatform()
const editorStore = useEditorStore()
const themeStore = useThemeStore()
const projectStore = useProjectStore()

const activeModel = computed<SceneModel | null>(() => {
  const id = editorStore.modelSetupId
  if (!id) return null
  return (projectStore.project.scene.models ?? []).find((m) => m.id === id) ?? null
})

const activeTool = ref<SetupTool>('surfaces')
const discoveredMeshes = ref<string[]>([])
const selectedMeshName = ref<string | null>(null)
const activeSurfaceMaterial = ref<SurfaceMaterialKind>('wood')

// Draft editable state committed on "Done"
const draftName = ref('')
const draftRole = ref<ModelRole>('room')
const draftLocked = ref(true)
const draftScale = ref(1)
const draftSurfaces = ref<ModelSurfaceAssignment[]>([])
const draftMountPoints = ref<ModelMountPoint[]>([])
const draftMovingParts = ref<ModelMovingPart[]>([])
const draftZones = ref<EnvironmentZoneRecord[]>([])

watch(
  activeModel,
  (model) => {
    if (!model) return
    activeTool.value = 'surfaces'
    selectedMeshName.value = null
    draftName.value = model.name
    draftRole.value = model.role
    draftLocked.value = model.locked
    draftScale.value = model.transform.scale
    draftSurfaces.value = (model.setup?.surfaces ?? []).map((s) => ({ ...s }))
    draftMountPoints.value = (model.setup?.mountPoints ?? []).map((m) => ({
      ...m,
      position: [...m.position],
      normal: [...m.normal],
    }))
    draftMovingParts.value = (model.setup?.movingParts ?? []).map((mv) => ({ ...mv }))
    draftZones.value = []
  },
  { immediate: true },
)

const pickMode = computed<'none' | 'mesh' | 'mount'>(() => {
  if (activeTool.value === 'surfaces' || activeTool.value === 'moving') return 'mesh'
  if (activeTool.value === 'mounts') return 'mount'
  return 'none'
})

const previewZones = computed<ViewportZoneItem[]>(() =>
  draftZones.value
    .filter((z) => z.shape.kind === 'box')
    .map((z) => ({
      id: z.id,
      name: z.name,
      min: z.shape.kind === 'box' ? z.shape.min : ([0, 0, 0] as Vec3),
      max: z.shape.kind === 'box' ? z.shape.max : ([1, 1, 1] as Vec3),
      selected: true,
      enabled: true,
    })),
)

function onMeshesLoaded(names: string[]) {
  discoveredMeshes.value = names
}

function onMeshPick(payload: { meshName: string; point: Vec3; normal: Vec3 }) {
  selectedMeshName.value = payload.meshName

  if (activeTool.value === 'surfaces') {
    assignSurfaceMaterial(payload.meshName, activeSurfaceMaterial.value)
  } else if (activeTool.value === 'mounts') {
    const idx = draftMountPoints.value.length + 1
    draftMountPoints.value = [
      ...draftMountPoints.value,
      {
        id: crypto.randomUUID(),
        name: idx === 1 ? 'Wall above door' : `Mount point ${idx}`,
        position: payload.point,
        normal: payload.normal,
      },
    ]
  } else if (activeTool.value === 'moving') {
    if (!draftMovingParts.value.some((m) => m.meshName === payload.meshName)) {
      draftMovingParts.value = [
        ...draftMovingParts.value,
        {
          id: crypto.randomUUID(),
          name: payload.meshName,
          meshName: payload.meshName,
          kind: 'hinge',
          axis: 'y',
          min: 0,
          max: 90,
          value: 0,
        },
      ]
    }
  }
}

function assignSurfaceMaterial(meshName: string, material: SurfaceMaterialKind) {
  const existingIdx = draftSurfaces.value.findIndex((s) => s.meshName === meshName)
  if (existingIdx >= 0) {
    draftSurfaces.value = draftSurfaces.value.map((s, idx) =>
      idx === existingIdx ? { meshName, material } : s,
    )
  } else {
    draftSurfaces.value = [...draftSurfaces.value, { meshName, material }]
  }
}

function removeSurface(meshName: string) {
  draftSurfaces.value = draftSurfaces.value.filter((s) => s.meshName !== meshName)
}

function onAssignDiscoveredMesh(meshName: string) {
  selectedMeshName.value = meshName
  assignSurfaceMaterial(meshName, activeSurfaceMaterial.value)
}

function onUpdateDraftZoneAxis(zone: EnvironmentZoneRecord, axis: 0 | 1 | 2, rawValue: string) {
  if (zone.shape.kind !== 'box') return
  const dim = Math.max(0.2, Number(rawValue) || 1)
  const min: [number, number, number] = [...zone.shape.min]
  const max: [number, number, number] = [...zone.shape.max]
  if (axis === 1) {
    max[1] = min[1] + dim
  } else {
    const center = (min[axis] + max[axis]) / 2
    min[axis] = center - dim / 2
    max[axis] = center + dim / 2
  }
  zone.shape = { kind: 'box', min, max }
}

function addModelZone() {
  const existingAll = [...(projectStore.project.environment.zones ?? []), ...draftZones.value]
  const base = createDefaultZonePayload(existingAll)
  const model = activeModel.value
  const sx = model ? Math.max(0.4, model.sizeM[0] * 0.6) : 1.5
  const sy = model ? Math.max(0.4, model.sizeM[1] * 0.8) : 2.0
  const sz = model ? Math.max(0.4, model.sizeM[2] * 0.6) : 1.5
  draftZones.value = [
    ...draftZones.value,
    {
      ...base,
      name: draftZones.value.length === 0 ? 'Kitchen' : base.name,
      shape: {
        kind: 'box',
        min: [-sx / 2, 0, -sz / 2],
        max: [sx / 2, sy, sz / 2],
      },
    },
  ]
}

function removeDraftZone(id: string) {
  draftZones.value = draftZones.value.filter((z) => z.id !== id)
}

function removeMountPoint(id: string) {
  draftMountPoints.value = draftMountPoints.value.filter((m) => m.id !== id)
}

function removeMovingPart(id: string) {
  draftMovingParts.value = draftMovingParts.value.filter((m) => m.id !== id)
}

function seatOnFloor() {
  const model = activeModel.value
  if (!model) return
  projectStore.run('update_model', {
    id: model.id,
    transform: {
      ...model.transform,
      position: [model.transform.position[0], 0, model.transform.position[2]],
    },
  })
}

async function commitDone() {
  const model = activeModel.value
  if (!model) {
    editorStore.closeModelSetup()
    return
  }

  const nextSetup: ModelSetup = {
    surfaces: draftSurfaces.value,
    mountPoints: draftMountPoints.value,
    movingParts: draftMovingParts.value,
    colliders: (model.setup?.colliders ?? []).map((c) => ({ ...c, kind: draftRole.value })),
  }

  const clampedScale =
    Number.isFinite(draftScale.value) && draftScale.value > 0 ? draftScale.value : 1

  projectStore.run('update_model', {
    id: model.id,
    name: draftName.value.trim() || model.name,
    role: draftRole.value,
    locked: draftLocked.value,
    transform: {
      ...model.transform,
      scale: clampedScale,
    },
    setup: nextSetup,
  })

  for (const zone of draftZones.value) {
    projectStore.run('add_zone', zone)
  }

  const updated = (projectStore.project.scene.models ?? []).find((m) => m.id === model.id)
  if (updated) {
    void saveModelSidecarIfPossible(platform, updated)
  }

  editorStore.closeModelSetup()
}

const tools: { id: SetupTool; label: string; icon: typeof IconLayers }[] = [
  { id: 'surfaces', label: 'Surfaces', icon: IconLayers },
  { id: 'zones', label: 'Zones', icon: IconModel },
  { id: 'mounts', label: 'Mount points', icon: IconPin },
  { id: 'moving', label: 'Moving parts', icon: IconRoom },
  { id: 'general', label: 'General', icon: IconSliders },
]

const surfaceMaterials: { id: SurfaceMaterialKind; label: string; swatch: string }[] = [
  { id: 'wood', label: 'Wood', swatch: '#a47148' },
  { id: 'glass', label: 'Glass', swatch: '#60a5fa' },
  { id: 'concrete', label: 'Concrete', swatch: '#9ca3af' },
  { id: 'metal', label: 'Metal', swatch: '#cbd5e1' },
  { id: 'fabric', label: 'Fabric', swatch: '#c084fc' },
  { id: 'plant', label: 'Plant', swatch: '#4ade80' },
]
</script>

<template>
  <div
    v-if="activeModel"
    role="dialog"
    aria-label="Model setup"
    class="fixed inset-0 z-50 flex flex-col bg-skema-app text-skema-text"
  >
    <!-- Top bar: Model name + Done / Cancel top-right (World and Custom Parts v1 D) -->
    <header
      class="flex h-12 shrink-0 items-center justify-between border-b border-skema-border bg-skema-panel px-4"
    >
      <div class="flex items-center gap-3">
        <h1 class="text-sm font-semibold text-skema-text">Set up {{ activeModel.name }}</h1>
        <span class="rounded bg-skema-subtle px-2 py-0.5 tabular-nums text-xs text-skema-muted">
          {{ formatDimensionsMetres(activeModel.sizeM) }},
          {{ activeModel.triangleCount.toLocaleString() }} triangles
        </span>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex h-8 items-center justify-center rounded-full border border-skema-border bg-skema-panel px-3 text-xs font-medium text-skema-text hover:bg-skema-subtle"
          @click="editorStore.closeModelSetup()"
        >
          Cancel
        </button>
        <button
          type="button"
          class="inline-flex h-8 items-center justify-center rounded-full bg-brand px-4 text-xs font-medium text-on-ink hover:bg-brand/90"
          @click="void commitDone()"
        >
          Done
        </button>
      </div>
    </header>

    <!-- Main 3-pane body: left toolbar, middle 3D model, right properties -->
    <div class="flex min-h-0 flex-1 overflow-hidden">
      <!-- Left toolbar -->
      <nav
        aria-label="Model setup tools"
        class="flex w-36 shrink-0 flex-col gap-1 border-r border-skema-border bg-skema-panel p-2 select-none"
      >
        <button
          v-for="tool in tools"
          :key="tool.id"
          type="button"
          :aria-pressed="activeTool === tool.id"
          :class="[
            'flex items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors',
            activeTool === tool.id
              ? 'bg-brand-subtle text-brand'
              : 'text-skema-muted hover:bg-skema-subtle hover:text-skema-text',
          ]"
          @click="activeTool = tool.id"
        >
          <component :is="tool.icon" class="size-4 shrink-0" />
          <span>{{ tool.label }}</span>
        </button>
      </nav>

      <!-- Middle 3D viewport -->
      <div class="relative min-h-0 min-w-0 flex-1 bg-skema-viewport">
        <ModelSetupViewport
          :dark="themeStore.dark"
          :model-id="activeModel.id"
          :glb-base64="activeModel.glbBase64"
          :surfaces="draftSurfaces"
          :mount-points="draftMountPoints"
          :moving-parts="draftMovingParts"
          :zones="previewZones"
          :selected-mesh-name="selectedMeshName"
          :pick-mode="pickMode"
          @mesh-pick="onMeshPick"
          @meshes-loaded="onMeshesLoaded"
        />

        <div
          class="pointer-events-none absolute top-3 left-3 rounded-lg bg-skema-inverse/90 px-2.5 py-1 text-xs font-medium text-on-ink shadow-sm"
        >
          <template v-if="activeTool === 'surfaces'">
            Click a mesh to assign surface material ({{ activeSurfaceMaterial }})
          </template>
          <template v-else-if="activeTool === 'mounts'">
            Click any surface on the model to drop a snap mount point
          </template>
          <template v-else-if="activeTool === 'moving'">
            Click a mesh to configure a hinge or slide axis
          </template>
          <template v-else-if="activeTool === 'zones'">
            Add environment zones inside the model; saved to the room on Done
          </template>
          <template v-else>
            Adjust model scale, seating plane, collider role, and lock state
          </template>
        </div>
      </div>

      <!-- Right properties list -->
      <aside
        aria-label="Model setup properties"
        class="flex w-76 shrink-0 flex-col border-l border-skema-border bg-skema-panel"
      >
        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5">
          <!-- Surfaces tool -->
          <template v-if="activeTool === 'surfaces'">
            <div class="space-y-2">
              <h2 class="text-xs font-semibold text-skema-muted">Surface material</h2>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  v-for="mat in surfaceMaterials"
                  :key="mat.id"
                  type="button"
                  :aria-pressed="activeSurfaceMaterial === mat.id"
                  :class="[
                    'flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors',
                    activeSurfaceMaterial === mat.id
                      ? 'border-brand bg-brand-subtle text-brand'
                      : 'border-skema-border bg-skema-panel text-skema-text hover:bg-skema-subtle',
                  ]"
                  @click="activeSurfaceMaterial = mat.id"
                >
                  <span
                    class="size-3 rounded-full border border-black/15"
                    :style="{ backgroundColor: mat.swatch }"
                  />
                  <span>{{ mat.label }}</span>
                </button>
              </div>
            </div>

            <div class="space-y-1.5">
              <h3 class="text-[13.5px] font-semibold text-skema-text">
                Assigned meshes ({{ draftSurfaces.length }})
              </h3>
              <p v-if="draftSurfaces.length === 0" class="text-xs text-skema-muted">
                Click a mesh in the 3D view or pick from discovered meshes below.
              </p>
              <div
                v-for="s in draftSurfaces"
                :key="s.meshName"
                class="flex items-center justify-between gap-2 rounded-md border border-skema-border bg-skema-subtle/40 px-2 py-1.5 text-xs"
              >
                <span class="truncate font-medium">{{ s.meshName }}</span>
                <div class="flex items-center gap-1.5">
                  <span class="rounded bg-skema-panel px-1.5 py-0.5 text-xs capitalize">
                    {{ s.material }}
                  </span>
                  <button
                    type="button"
                    class="text-skema-muted hover:text-status-error"
                    @click="removeSurface(s.meshName)"
                  >
                    <IconTrash class="size-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div v-if="discoveredMeshes.length > 0" class="space-y-1">
              <h3 class="text-[13.5px] font-semibold text-skema-text">Model meshes</h3>
              <button
                v-for="meshName in discoveredMeshes"
                :key="meshName"
                type="button"
                class="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs text-skema-text hover:bg-skema-subtle"
                @click="onAssignDiscoveredMesh(meshName)"
              >
                <span class="truncate">{{ meshName }}</span>
                <span class="text-xs text-skema-muted">Assign</span>
              </button>
            </div>
          </template>

          <!-- Zones tool -->
          <template v-else-if="activeTool === 'zones'">
            <div class="flex items-center justify-between">
              <h2 class="text-xs font-semibold text-skema-muted">Model zones</h2>
              <button
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-skema-border bg-skema-panel px-2 py-1 text-xs font-medium hover:bg-skema-subtle"
                @click="addModelZone"
              >
                <IconPlus class="size-3.5" />
                <span>Add zone</span>
              </button>
            </div>

            <p v-if="draftZones.length === 0" class="text-xs text-skema-muted">
              Add an environment zone box (for example "Kitchen") aligned with this model.
            </p>

            <div
              v-for="z in draftZones"
              :key="z.id"
              class="space-y-2 rounded-md border border-skema-border bg-skema-subtle/40 p-2.5"
            >
              <div class="flex items-center gap-1.5">
                <input
                  v-model="z.name"
                  type="text"
                  class="h-8 flex-1 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] font-medium focus:border-brand focus:outline-none"
                />
                <button
                  type="button"
                  class="text-skema-muted hover:text-status-error"
                  @click="removeDraftZone(z.id)"
                >
                  <IconTrash class="size-4" />
                </button>
              </div>
              <div v-if="z.shape.kind === 'box'" class="grid grid-cols-3 gap-1.5 text-xs">
                <label class="space-y-0.5">
                  <span class="text-skema-muted">Width (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.2"
                    :value="Math.round((z.shape.max[0] - z.shape.min[0]) * 100) / 100"
                    class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px]"
                    @change="onUpdateDraftZoneAxis(z, 0, ($event.target as HTMLInputElement).value)"
                  />
                </label>
                <label class="space-y-0.5">
                  <span class="text-skema-muted">Height (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.2"
                    :value="Math.round((z.shape.max[1] - z.shape.min[1]) * 100) / 100"
                    class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px]"
                    @change="onUpdateDraftZoneAxis(z, 1, ($event.target as HTMLInputElement).value)"
                  />
                </label>
                <label class="space-y-0.5">
                  <span class="text-skema-muted">Depth (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.2"
                    :value="Math.round((z.shape.max[2] - z.shape.min[2]) * 100) / 100"
                    class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px]"
                    @change="onUpdateDraftZoneAxis(z, 2, ($event.target as HTMLInputElement).value)"
                  />
                </label>
              </div>
            </div>
          </template>

          <!-- Mount points tool -->
          <template v-else-if="activeTool === 'mounts'">
            <h2 class="text-xs font-semibold text-skema-muted">
              Mount points ({{ draftMountPoints.length }})
            </h2>
            <p v-if="draftMountPoints.length === 0" class="text-xs text-skema-muted">
              Click anywhere on the 3D model to add a named mount point where parts snap.
            </p>
            <div
              v-for="mp in draftMountPoints"
              :key="mp.id"
              class="space-y-1 rounded-md border border-skema-border bg-skema-subtle/40 p-2"
            >
              <div class="flex items-center gap-1.5">
                <input
                  v-model="mp.name"
                  type="text"
                  class="h-8 flex-1 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] font-medium"
                />
                <button
                  type="button"
                  class="text-skema-muted hover:text-status-error"
                  @click="removeMountPoint(mp.id)"
                >
                  <IconTrash class="size-4" />
                </button>
              </div>
              <div class="tabular-nums text-xs text-skema-muted">
                ({{ mp.position[0].toFixed(2) }}, {{ mp.position[1].toFixed(2) }},
                {{ mp.position[2].toFixed(2) }}) m
              </div>
            </div>
          </template>

          <!-- Moving parts tool -->
          <template v-else-if="activeTool === 'moving'">
            <h2 class="text-xs font-semibold text-skema-muted">
              Moving parts ({{ draftMovingParts.length }})
            </h2>
            <p v-if="draftMovingParts.length === 0" class="text-xs text-skema-muted">
              Click a mesh in the 3D view (like a door, window, or drawer) to add a hinge or slide
              axis and preview it.
            </p>
            <div
              v-for="mv in draftMovingParts"
              :key="mv.id"
              class="space-y-2 rounded-md border border-skema-border bg-skema-subtle/40 p-2.5"
            >
              <div class="flex items-center justify-between gap-1.5">
                <input
                  v-model="mv.name"
                  type="text"
                  class="h-8 flex-1 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] font-medium"
                />
                <button
                  type="button"
                  class="text-skema-muted hover:text-status-error"
                  @click="removeMovingPart(mv.id)"
                >
                  <IconTrash class="size-4" />
                </button>
              </div>

              <div class="grid grid-cols-2 gap-1.5 text-xs">
                <select
                  v-model="mv.kind"
                  class="h-8 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px]"
                >
                  <option value="hinge">Hinge (deg)</option>
                  <option value="slide">Slide (m)</option>
                </select>
                <select
                  v-model="mv.axis"
                  class="h-8 rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px]"
                >
                  <option value="x">Axis X</option>
                  <option value="y">Axis Y</option>
                  <option value="z">Axis Z</option>
                </select>
              </div>

              <div class="grid grid-cols-2 gap-1.5 text-xs">
                <label class="space-y-0.5">
                  <span class="text-skema-muted">Closed</span>
                  <input
                    v-model.number="mv.min"
                    type="number"
                    step="0.1"
                    class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px]"
                  />
                </label>
                <label class="space-y-0.5">
                  <span class="text-skema-muted">Open</span>
                  <input
                    v-model.number="mv.max"
                    type="number"
                    step="0.1"
                    class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px]"
                  />
                </label>
              </div>

              <div class="space-y-1">
                <div class="flex items-center justify-between text-xs text-skema-muted">
                  <span>Preview</span>
                  <span class="tabular-nums text-skema-text">
                    {{ mv.value }}{{ mv.kind === 'hinge' ? '°' : ' m' }}
                  </span>
                </div>
                <input
                  v-model.number="mv.value"
                  type="range"
                  :min="Math.min(mv.min, mv.max)"
                  :max="Math.max(mv.min, mv.max)"
                  :step="mv.kind === 'hinge' ? 1 : 0.02"
                  class="h-1.5 w-full cursor-pointer accent-brand"
                />
              </div>
            </div>
          </template>

          <!-- General tool (scale, seating plane, collider role, lock) -->
          <template v-else>
            <div class="space-y-3">
              <h2 class="text-xs font-semibold text-skema-muted">Model settings</h2>

              <label class="block space-y-1">
                <span class="text-xs text-skema-muted">Name</span>
                <input
                  v-model="draftName"
                  type="text"
                  class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] text-skema-text focus:border-brand focus:outline-none"
                />
              </label>

              <label class="block space-y-1">
                <span class="text-xs text-skema-muted">Scale multiplier</span>
                <input
                  v-model.number="draftScale"
                  type="number"
                  min="0.01"
                  max="100"
                  step="0.05"
                  class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 tabular-nums text-[13px] text-skema-text focus:border-brand focus:outline-none"
                />
              </label>

              <label class="block space-y-1">
                <span class="text-xs text-skema-muted">Collider role</span>
                <select
                  v-model="draftRole"
                  class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] text-skema-text"
                >
                  <option value="room">Room (blocks PIR &amp; HC-SR04)</option>
                  <option value="obstacle">Obstacle (blocks PIR &amp; HC-SR04)</option>
                  <option value="prop">Prop (visual only)</option>
                </select>
              </label>

              <div class="flex items-center justify-between">
                <span class="text-xs text-skema-text">Lock in 3D scene</span>
                <Switch
                  :model-value="draftLocked"
                  @update:model-value="draftLocked = Boolean($event)"
                />
              </div>

              <button
                type="button"
                class="inline-flex h-8 w-full items-center justify-center rounded-full border border-skema-border bg-skema-panel text-xs font-medium text-skema-text hover:bg-skema-subtle"
                @click="seatOnFloor"
              >
                Seat on floor (Y = 0)
              </button>
            </div>
          </template>
        </div>
      </aside>
    </div>
  </div>
</template>
