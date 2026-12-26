<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { isHoseSourcePart, type PartInstance, type Transform } from '@skema/project-format'
import { RFID_CARD_PART_IDS, RFID_READER_PART_ID } from '@skema/parts'
import { CONTROL_VALUES_PROPERTY, controlSourcePartId, trimmersOf } from '@skema/parts/sdk'
import { clampAboveFloor, quaternionToYawDeg, yawDegToQuaternion } from '@skema/scene'
import BenchSupplyOutputSection from '@/components/inspector/BenchSupplyOutputSection.vue'
import LiveReadingTile from '@/components/inspector/LiveReadingTile.vue'
import LogicIcSection from '@/components/inspector/LogicIcSection.vue'
import MountSection from '@/components/inspector/MountSection.vue'
import CameraSection from '@/components/inspector/CameraSection.vue'
import { useCameraStore } from '@/stores/camera'
import ConnectSection from '@/components/inspector/ConnectSection.vue'
import CustomControlsSection from '@/components/inspector/CustomControlsSection.vue'
import TrimmersSection from '@/components/inspector/TrimmersSection.vue'
import RfidSection from '@/components/inspector/RfidSection.vue'
import SensorCurveSection from '@/components/inspector/SensorCurveSection.vue'
import { sensorFieldsOf } from '@/services/sensorCurves/sensorCurveUi'
import { isSensorPartId } from '@/services/worldService'
import NetworkInspectorSection from '@/components/inspector/NetworkInspectorSection.vue'
import PartPinsSection from '@/components/inspector/PartPinsSection.vue'
import PartPropertiesSection from '@/components/inspector/PartPropertiesSection.vue'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { isWifiBoard } from '@/services/networkFormat'
import { isBenchSupplyManifest, isLogicIcPartId } from '@skema/sim-core'
import { getCatalogPart, getEffectiveManifestCatalog } from '@/services/partsCatalog'
import { formatRotationDeg, parseRotationDeg } from '@/services/propertyUnits'
import { formatCm, parseCmInput } from '@/services/units'
import { seatChanges } from '@/services/seating'
import { useEditorStore } from '@/stores/editor'
import { useProjectStore } from '@/stores/project'
import { useSimulationStore } from '@/stores/simulation'

const props = defineProps<{
  part: PartInstance
}>()

const projectStore = useProjectStore()
const editorStore = useEditorStore()
const simStore = useSimulationStore()

const catalogEntry = computed(() => getCatalogPart(props.part.partId))

const liveSensorTelemetry = computed(() => simStore.getSensorTelemetry(props.part))
const hasSensorCurves = computed(() => sensorFieldsOf(props.part.partId).length > 0)

const manifest = computed(() => getEffectiveManifestCatalog().get(props.part.partId))
const trimmers = computed(() => trimmersOf(props.part.partId, manifest.value))
const hasOwnControls = computed(() => (manifest.value?.controls?.length ?? 0) > 0)

/** Bench power supply (3.11): Output section at the top; its settings leave the Properties list. */
const isBenchSupply = computed(() => isBenchSupplyManifest(manifest.value))
const BENCH_SUPPLY_KEYS = ['v_set', 'i_limit', 'output_on'] as const

/** RFID cards and readers: UID, Tap card and what the reader sees (RFID, Gas and IR UI v1). */
const isRfidCard = computed(() => RFID_CARD_PART_IDS.has(props.part.partId))
const isRfidPart = computed(() => isRfidCard.value || props.part.partId === RFID_READER_PART_ID)
const RFID_CARD_KEYS = ['uid'] as const

/** Settings that have their own section leave the Properties list. */
const sectionKeys = computed<readonly string[]>(() => [
  CONTROL_VALUES_PROPERTY,
  ...(isBenchSupply.value ? BENCH_SUPPLY_KEYS : []),
  ...(isRfidCard.value ? RFID_CARD_KEYS : []),
  ...trimmers.value.map((t) => t.property),
])

/** 74HC gate and shift-register chips (Phase 9): pinout drawing with live levels. */
const isLogicIc = computed(() => isLogicIcPartId(props.part.partId))
const isCameraPart = computed(() => useCameraStore().cameras.some((c) => c.id === props.part.id))

/** A mounted board moves with its host: its position and rotation are not edited here (ADR-091). */
const isMounted = computed(() => props.part.mount !== undefined)
const carriesMounted = computed(() =>
  projectStore.project.parts.some((p) => p.mount?.hostId === props.part.id),
)
// A ribbon-cabled board (the GPIO breakout) keeps its own position.
const positionLocked = computed(
  () => simStore.isEditingLocked || (isMounted.value && props.part.mount?.ribbon !== true),
)

/** Pumps, valves and flow sensors have a hose outlet (Water Simulation v1). */
const canDrawHose = computed(() => isHoseSourcePart(props.part.partId))
const drawingHoseHere = computed(() => {
  const from = editorStore.drawingHose?.from
  return from?.kind === 'part' && from.id === props.part.id
})

function toggleDrawHose() {
  if (drawingHoseHere.value) editorStore.stopDrawingHose()
  else editorStore.startDrawingHose({ kind: 'part', id: props.part.id })
}

/** The sensor holder of a tank points the part down; turning it upright here would undo that. */
const tilted = computed(() => {
  const [x, , z] = props.part.transform.rotation
  return Math.hypot(x, z) > 1e-3
})

const displayedTransform = computed(() =>
  editorStore.liveTransform?.partId === props.part.id
    ? editorStore.liveTransform.transform
    : props.part.transform,
)

const displayedPosition = computed(() => displayedTransform.value.position)
const displayedYawDeg = computed(() => quaternionToYawDeg(displayedTransform.value.rotation))

const posDraft = ref<[string, string, string]>([
  formatCm(displayedPosition.value[0]),
  formatCm(displayedPosition.value[1]),
  formatCm(displayedPosition.value[2]),
])
const rotationDraft = ref(formatRotationDeg(displayedYawDeg.value))
const rotationInvalid = ref(false)

function syncPositionFrom(pos: readonly [number, number, number]) {
  posDraft.value = [formatCm(pos[0]), formatCm(pos[1]), formatCm(pos[2])]
}

watch(
  displayedPosition,
  (nextPos) => {
    syncPositionFrom(nextPos)
  },
  { deep: true },
)

watch(
  () => [props.part.id, displayedYawDeg.value] as const,
  ([, nextYaw]) => {
    rotationDraft.value = formatRotationDeg(nextYaw)
    rotationInvalid.value = false
  },
)

/** Over a breadboard the legs go into the nearest holes, as when the part is dragged. */
function movePart(transform: Transform) {
  const [change] = seatChanges(projectStore.project, [{ id: props.part.id, transform }])
  projectStore.run('move_part', change)
}

function commitAxis(axis: 0 | 1 | 2) {
  if (positionLocked.value) {
    posDraft.value[axis] = formatCm(props.part.transform.position[axis])
    return
  }
  const raw = posDraft.value[axis]
  const parsedMetres = parseCmInput(raw)
  if (parsedMetres === null) {
    posDraft.value[axis] = formatCm(props.part.transform.position[axis])
    return
  }
  const valueMetres = axis === 1 ? clampAboveFloor(parsedMetres) : parsedMetres
  const current = props.part.transform.position
  if (Math.abs(valueMetres - current[axis]) < 1e-6) {
    posDraft.value[axis] = formatCm(current[axis])
    return
  }
  const nextPosition: [number, number, number] = [current[0], current[1], current[2]]
  nextPosition[axis] = valueMetres
  movePart({ ...props.part.transform, position: nextPosition })
}

function revertAxis(axis: 0 | 1 | 2, event: KeyboardEvent) {
  posDraft.value[axis] = formatCm(props.part.transform.position[axis])
  ;(event.target as HTMLInputElement | null)?.blur()
}

function onRotationInput(value: string) {
  rotationDraft.value = value
  if (rotationInvalid.value) rotationInvalid.value = false
}

function commitRotation() {
  if (positionLocked.value || tilted.value) {
    rotationDraft.value = formatRotationDeg(quaternionToYawDeg(props.part.transform.rotation))
    return
  }
  const parsedDeg = parseRotationDeg(rotationDraft.value)
  if (parsedDeg === null) {
    rotationInvalid.value = true
    return
  }
  rotationInvalid.value = false
  const normalizedTarget = ((parsedDeg % 360) + 360) % 360
  const currentYaw = quaternionToYawDeg(props.part.transform.rotation)
  rotationDraft.value = formatRotationDeg(normalizedTarget)

  const diff = Math.abs(normalizedTarget - currentYaw)
  if (Math.min(diff, 360 - diff) < 1e-3) return

  movePart({ ...props.part.transform, rotation: yawDegToQuaternion(normalizedTarget) })
}

function revertRotation(event: KeyboardEvent) {
  rotationDraft.value = formatRotationDeg(quaternionToYawDeg(props.part.transform.rotation))
  rotationInvalid.value = false
  ;(event.target as HTMLInputElement | null)?.blur()
}

/** The library part whose live controls it has: a copy keeps the original's (Custom Controls v1, D). */
const controlPartId = computed(() => controlSourcePartId(props.part.partId, manifest.value))

const isButtonPart = computed(
  () => controlPartId.value === 'button_6x6' || controlPartId.value === 'button_12x12',
)

const isPotPart = computed(
  () => controlPartId.value === 'pot_rotary_10k' || controlPartId.value === 'pot_trimmer_10k',
)

const isSwitchPart = computed(
  () => controlPartId.value === 'switch_toggle' || controlPartId.value === 'switch_slide',
)

const isDipSwitchPart = computed(() => controlPartId.value === 'dip_switch_4')

const isTouchPart = computed(() => controlPartId.value === 'touch_ttp223')

const isIrObstaclePart = computed(() => controlPartId.value === 'ir_obstacle')

const isLcdKeypad = computed(() => controlPartId.value === 'shield_lcd_keypad')
const isKeypadPart = computed(() => controlPartId.value === 'keypad_4x4' || isLcdKeypad.value)
const keypadRows = computed<readonly (readonly string[])[]>(() => {
  if (isLcdKeypad.value) return LCD_KEYPAD_ROWS
  const layout = manifest.value?.properties?.layout
  return Array.isArray(layout) ? (layout as string[][]) : []
})

const isIrRemotePart = computed(() => controlPartId.value === 'ir_remote_21')

const isHeldDown = computed(() => simStore.isHeld(props.part.id))
const isButtonPressed = computed(() => simStore.pressedButtonIds.has(props.part.id))
const potRatioPct = computed(() => Math.round(simStore.getPotRatio(props.part.id) * 100))
const switchPosition = computed(() => simStore.getSwitchPosition(props.part.id))
const dipState = computed(() => simStore.getDipState(props.part.id))
const isTouchActive = computed(() => simStore.touchedPartIds.has(props.part.id))
const touchMode = computed(() => {
  const mode = props.part.properties.mode ?? catalogEntry.value?.properties.mode
  return mode === 'toggle' ? 'toggle' : 'momentary'
})
const pressedKeypadKeys = computed(() => new Set(simStore.getPressedKeypadKeys(props.part.id)))
const pressedIrKey = computed(() => simStore.pressedIrKeyByPartId[props.part.id] ?? null)

/** In the order the buttons sit on the shield, from left to right. */
const LCD_KEYPAD_ROWS: readonly (readonly string[])[] = [
  ['RST', 'RIGHT', 'UP'],
  ['DOWN', 'LEFT', 'SELECT'],
]

const IR_REMOTE_ROWS: readonly (readonly string[])[] = [
  ['CH-', 'CH', 'CH+'],
  ['|<<', '>>|', '>||'],
  ['-', '+', 'EQ'],
  ['0', '100+', '200+'],
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
]

function onTouchPointerDown() {
  if (touchMode.value === 'toggle') {
    void simStore.toggleTouchActive(props.part.id)
  } else {
    void simStore.pressByHand(props.part.id, true)
  }
}

function onTouchPointerUp() {
  if (touchMode.value === 'momentary') {
    void simStore.pressByHand(props.part.id, false)
  }
}

function onIrKeyDown(key: string) {
  const address =
    typeof props.part.properties.address === 'number'
      ? props.part.properties.address
      : typeof catalogEntry.value?.properties.address === 'number'
        ? catalogEntry.value.properties.address
        : 0
  const keys = catalogEntry.value?.properties.keys as Record<string, number> | undefined
  void simStore.triggerIrRemoteKey(props.part.id, key, address, keys?.[key])
}

function onIrKeyUp() {
  void simStore.triggerIrRemoteKey(props.part.id, null)
}

const hasLiveInputControl = computed(
  () =>
    isSwitchPart.value ||
    isDipSwitchPart.value ||
    (simStore.isLive &&
      (isButtonPart.value ||
        isPotPart.value ||
        isTouchPart.value ||
        isIrObstaclePart.value ||
        isKeypadPart.value ||
        isIrRemotePart.value)),
)

function onPotSliderInput(event: Event) {
  const pct = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(pct)) {
    void simStore.setPotRatio(props.part.id, pct / 100)
  }
}

const axes: { index: 0 | 1 | 2; label: string }[] = [
  { index: 0, label: 'X' },
  { index: 1, label: 'Y' },
  { index: 2, label: 'Z' },
]
</script>

<template>
  <div class="space-y-5 p-4">
    <!-- Bench power supply Output section (Bench Power Supply v1) -->
    <template v-if="isBenchSupply">
      <BenchSupplyOutputSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Live Sensor Readings & "Environment here" while running/paused (World and Custom Parts v1 A) -->
    <template v-if="liveSensorTelemetry">
      <section class="space-y-2.5" aria-label="Live sensor readings">
        <div class="flex items-center justify-between">
          <h3 class="text-[13.5px] font-semibold text-skema-text">Live readings</h3>
          <span class="text-xs font-medium text-status-run">
            {{ simStore.isRunning ? 'Running' : 'Paused' }}
          </span>
        </div>

        <div
          :class="[
            'grid gap-2',
            liveSensorTelemetry.tiles.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
          ]"
        >
          <LiveReadingTile
            v-for="tile in liveSensorTelemetry.tiles"
            :key="tile.label"
            :label="tile.label"
            :value="tile.value"
            :unit="tile.unit"
            :accent="tile.accent === 'active' ? 'active' : 'normal'"
          />
        </div>

        <div
          v-if="isSensorPartId(part.partId)"
          class="space-y-1.5 rounded-lg border border-skema-border bg-skema-subtle/40 p-2.5"
        >
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-skema-muted"> Environment here </span>
            <span class="font-medium text-brand">
              {{ liveSensorTelemetry.environmentHere.zoneName }}
            </span>
          </div>
          <div class="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums text-xs text-skema-text">
            <span>{{ liveSensorTelemetry.environmentHere.temperatureC.toFixed(1) }} °C</span>
            <span>{{ Math.round(liveSensorTelemetry.environmentHere.humidityPct) }} % RH</span>
            <span>{{ Math.round(liveSensorTelemetry.environmentHere.lightLux) }} lux</span>
            <span
              >{{ Math.round(liveSensorTelemetry.environmentHere.soilMoisturePct) }} % soil</span
            >
            <span>{{ Math.round(liveSensorTelemetry.environmentHere.pressureHpa) }} hPa</span>
            <span>{{ Math.round(liveSensorTelemetry.environmentHere.soundDb) }} dB</span>
          </div>
        </div>
      </section>

      <Separator class="bg-skema-border" />
    </template>

    <!-- Sensor sliders and curves (Real Network UI v1 E, Phase 8 step 8.4) -->
    <template v-if="hasSensorCurves">
      <SensorCurveSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Live interactive controls -->
    <template v-if="hasLiveInputControl">
      <section class="space-y-2">
        <h3 class="text-[13.5px] font-semibold text-skema-text">
          {{ simStore.isLive ? 'Live Control' : 'Switch Position' }}
        </h3>

        <button
          v-if="isButtonPart"
          type="button"
          :aria-pressed="isButtonPressed"
          :class="[
            'inline-flex h-8 w-full items-center justify-center rounded-full border text-xs font-medium transition-colors select-none',
            isButtonPressed
              ? 'border-brand bg-brand text-on-ink'
              : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
          ]"
          @pointerdown.prevent="void simStore.pressByHand(part.id, true)"
          @pointerup="void simStore.pressByHand(part.id, false)"
          @pointerleave="isButtonPressed && void simStore.pressByHand(part.id, false)"
          @pointercancel="void simStore.pressByHand(part.id, false)"
        >
          {{ isHeldDown ? 'Held down' : isButtonPressed ? 'Pressed' : 'Press' }}
        </button>

        <div v-else-if="isPotPart" class="space-y-1.5">
          <div class="flex items-center justify-between text-xs">
            <span class="text-skema-muted">Wiper</span>
            <span class="tabular-nums font-medium text-skema-text">{{ potRatioPct }} %</span>
          </div>
          <input
            type="range"
            min="0"
            max="100"
            :value="potRatioPct"
            aria-label="Potentiometer wiper position"
            class="h-1.5 w-full cursor-pointer accent-brand"
            @input="onPotSliderInput"
          />
        </div>

        <button
          v-else-if="isSwitchPart"
          type="button"
          :aria-pressed="switchPosition === 1"
          :class="[
            'inline-flex h-8 w-full items-center justify-between rounded-full border px-2.5 text-xs font-medium transition-colors select-none',
            switchPosition === 1
              ? 'border-brand bg-brand text-on-ink'
              : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
          ]"
          @click="void simStore.toggleSwitchPosition(part.id)"
        >
          <span>{{ switchPosition === 0 ? 'Position A' : 'Position B' }}</span>
          <span class="tabular-nums text-xs opacity-90">
            {{ switchPosition === 0 ? 'COM ↔ A' : 'COM ↔ B' }}
          </span>
        </button>

        <div v-else-if="isDipSwitchPart" class="grid grid-cols-5 gap-1.5">
          <button
            v-for="(on, idx) in dipState"
            :key="idx"
            type="button"
            :aria-pressed="on"
            :class="[
              'flex flex-col items-center justify-center rounded-md border py-1.5 text-xs font-medium transition-colors select-none',
              on
                ? 'border-brand bg-brand text-on-ink'
                : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
            ]"
            @click="void simStore.toggleDipSwitch(part.id, idx)"
          >
            <span class="tabular-nums text-xs">SW{{ idx + 1 }}</span>
            <span class="text-xs font-semibold">{{ on ? 'ON' : 'OFF' }}</span>
          </button>
        </div>

        <button
          v-else-if="isTouchPart"
          type="button"
          :aria-pressed="isTouchActive"
          :class="[
            'inline-flex h-8 w-full items-center justify-center rounded-full border text-xs font-medium transition-colors select-none',
            isTouchActive
              ? 'border-brand bg-brand text-on-ink'
              : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
          ]"
          @pointerdown.prevent="onTouchPointerDown"
          @pointerup="onTouchPointerUp"
          @pointerleave="touchMode === 'momentary' && isTouchActive && onTouchPointerUp()"
          @pointercancel="onTouchPointerUp"
        >
          {{
            touchMode === 'toggle'
              ? isTouchActive
                ? 'Active (tap to turn off)'
                : 'Tap to toggle'
              : isTouchActive
                ? 'Touched'
                : 'Touch'
          }}
        </button>

        <div
          v-else-if="isIrObstaclePart"
          class="flex items-center justify-between text-xs text-skema-text"
        >
          <span>Object in front</span>
          <Switch
            :model-value="isTouchActive"
            aria-label="Object in front"
            @update:model-value="void simStore.setTouchActive(part.id, Boolean($event))"
          />
        </div>

        <div
          v-else-if="isKeypadPart"
          :class="['grid gap-1', keypadRows[0]?.length === 3 ? 'grid-cols-3' : 'grid-cols-4']"
        >
          <template v-for="(row, rIdx) in keypadRows" :key="rIdx">
            <button
              v-for="key in row"
              :key="key"
              type="button"
              :aria-pressed="pressedKeypadKeys.has(key)"
              :class="[
                'flex h-8 items-center justify-center rounded-md border tabular-nums text-[13px] font-semibold transition-colors select-none',
                pressedKeypadKeys.has(key)
                  ? 'border-brand bg-brand text-on-ink'
                  : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
              ]"
              @pointerdown.prevent="
                void simStore.pressByHand(part.id, true, { key, hold: $event.shiftKey })
              "
              @pointerup="void simStore.pressByHand(part.id, false, { key })"
              @pointerleave="
                pressedKeypadKeys.has(key) && void simStore.pressByHand(part.id, false, { key })
              "
              @pointercancel="void simStore.pressByHand(part.id, false, { key })"
            >
              {{ key }}
            </button>
          </template>
        </div>

        <div v-else-if="isIrRemotePart" class="grid grid-cols-3 gap-1">
          <template v-for="(row, rIdx) in IR_REMOTE_ROWS" :key="rIdx">
            <button
              v-for="key in row"
              :key="key"
              type="button"
              :aria-pressed="pressedIrKey === key"
              :class="[
                'flex h-8 items-center justify-center rounded-md border tabular-nums text-[13px] font-semibold transition-colors select-none',
                pressedIrKey === key
                  ? 'border-brand bg-brand text-on-ink'
                  : 'border-skema-border bg-skema-subtle text-skema-text hover:bg-skema-subtle/80',
              ]"
              @pointerdown.prevent="onIrKeyDown(key)"
              @pointerup="onIrKeyUp"
              @pointerleave="pressedIrKey === key && onIrKeyUp()"
              @pointercancel="onIrKeyUp"
            >
              {{ key }}
            </button>
          </template>
        </div>
        <label
          v-if="isButtonPart || (isTouchPart && touchMode === 'momentary')"
          class="flex items-center justify-between text-xs text-skema-text"
        >
          <span>Hold it down</span>
          <Switch
            :model-value="isHeldDown"
            aria-label="Hold it down"
            data-testid="hold-down"
            @update:model-value="void simStore.setHeld(part.id, Boolean($event))"
          />
        </label>
        <p v-else-if="isKeypadPart" class="text-xs text-skema-muted">
          Shift+click a key to hold it down. Click it again to let go.
        </p>
      </section>

      <Separator class="bg-skema-border" />
    </template>

    <!-- Controls of a user-built part (Custom Controls v1, B) -->
    <template v-if="hasOwnControls">
      <CustomControlsSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Onboard potentiometers (Custom Controls v1, G) -->
    <template v-if="trimmers.length > 0">
      <TrimmersSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- RFID cards and readers (RFID, Gas and IR UI v1) -->
    <template v-if="isRfidPart">
      <RfidSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Wi-Fi boards: Network block (Network and Dashboard v1, section B) -->
    <template v-if="isWifiBoard(part.partId)">
      <NetworkInspectorSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Logic chips: pinout drawing, live level dots, gate table (Phase 9 UI v1, section A) -->
    <template v-if="isLogicIc">
      <LogicIcSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Camera parts: picture source, file, webcam fallback (Phase 9 UI v1, section C) -->
    <template v-if="isCameraPart">
      <CameraSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- What this part plugs into, one click each -->
    <ConnectSection :part="part" />

    <!-- Mounted expansion boards: stack, pins used, Unmount (Phase 9 UI v1, section B) -->
    <template v-if="isMounted || carriesMounted">
      <MountSection :part="part" />
      <Separator class="bg-skema-border" />
    </template>

    <!-- Water hose of a pump, valve or flow sensor (Water Simulation v1, section B) -->
    <template v-if="canDrawHose && !simStore.isEditingLocked">
      <button
        type="button"
        :aria-pressed="drawingHoseHere"
        :class="[
          'inline-flex h-8 w-full items-center justify-center rounded-full border text-xs font-medium transition-colors',
          drawingHoseHere
            ? 'border-brand bg-brand text-on-ink'
            : 'border-skema-border bg-skema-panel text-skema-text hover:bg-skema-subtle',
        ]"
        @click="toggleDrawHose"
      >
        {{ drawingHoseHere ? 'Cancel hose' : 'Draw hose' }}
      </button>
      <Separator class="bg-skema-border" />
    </template>

    <!-- 2. Position (X / Y / Z in cm) & Rotation (vertical axis in degrees) -->
    <section class="space-y-2.5">
      <div class="space-y-2">
        <div class="flex items-center justify-between">
          <h3 class="text-[13.5px] font-semibold text-skema-text">Position</h3>
          <span class="tabular-nums text-xs text-skema-muted">cm</span>
        </div>

        <div class="grid grid-cols-3 gap-1.5">
          <label
            v-for="axis in axes"
            :key="axis.label"
            class="flex items-center gap-1 rounded-md border border-skema-border bg-skema-panel px-2 py-1.5 transition-colors focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15"
          >
            <span class="text-xs font-medium text-skema-muted">{{ axis.label }}</span>
            <input
              v-model="posDraft[axis.index]"
              type="text"
              inputmode="decimal"
              :disabled="positionLocked"
              :title="isMounted ? 'Mounted: move the board it sits on, or Unmount it' : undefined"
              :aria-label="`Position ${axis.label} (cm)`"
              class="w-full min-w-0 bg-transparent tabular-nums text-xs text-skema-text focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @keydown.esc.prevent="revertAxis(axis.index, $event)"
              @blur="commitAxis(axis.index)"
            />
          </label>
        </div>
      </div>

      <div class="flex items-center justify-between gap-2">
        <span class="text-xs text-skema-text">Rotation</span>
        <input
          type="text"
          inputmode="decimal"
          :value="rotationDraft"
          :disabled="positionLocked || tilted"
          :title="isMounted ? 'Mounted: turn the board it sits on, or Unmount it' : undefined"
          aria-label="Rotation (degrees)"
          :aria-invalid="rotationInvalid"
          :class="[
            'h-8 w-[112px] shrink-0 rounded-md border bg-skema-panel px-2 text-right tabular-nums text-[13px] transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-60',
            rotationInvalid
              ? 'border-status-error bg-status-error/10 text-status-error focus:border-status-error focus:ring-2 focus:ring-status-error/20'
              : 'border-skema-border-strong text-skema-text focus:border-brand focus:ring-2 focus:ring-brand/15',
          ]"
          @input="onRotationInput(($event.target as HTMLInputElement).value)"
          @keydown.enter="commitRotation"
          @keydown.esc.prevent="revertRotation"
          @blur="commitRotation"
        />
      </div>
    </section>

    <Separator class="bg-skema-border" />

    <!-- 3. Properties (editable controls + read-only hardware facts) -->
    <PartPropertiesSection
      :part="part"
      :manifest-properties="catalogEntry?.properties ?? {}"
      :pin-count="catalogEntry?.pinCount ?? 0"
      :fidelity="catalogEntry?.fidelity ?? 'unknown'"
      :exclude-keys="sectionKeys"
    />

    <Separator class="bg-skema-border" />

    <!-- 4. Pins (type dot, pin name, custom label, 3D hover highlight) -->
    <PartPinsSection :part="part" :pins="catalogEntry?.pins ?? []" />
  </div>
</template>
