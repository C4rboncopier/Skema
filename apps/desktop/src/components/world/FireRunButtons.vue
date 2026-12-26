<script setup lang="ts">
import { computed } from 'vue'
import { IconSmoke, IconFlame, IconFire } from '@/icons'
import type { FireKind } from '@skema/project-format'
import { lightProblem } from '@/services/fireView'
import { useSimulationStore } from '@/stores/simulation'

/** Light, Put out and More smoke while running (Fire and Smoke Simulation v1, B and I). */
const props = defineProps<{ itemId: string; kind: FireKind }>()

const simStore = useSimulationStore()
const live = computed(() => simStore.fireState?.items[props.itemId])
const problem = computed(() => lightProblem(simStore.fireState, props.itemId))

const buttonClass =
  'inline-flex h-8 flex-auto items-center whitespace-nowrap px-2 justify-center gap-1 rounded-full border border-skema-border bg-skema-panel text-[13px] font-medium text-skema-text transition-colors hover:bg-skema-subtle disabled:cursor-not-allowed disabled:opacity-50'
</script>

<template>
  <div class="flex gap-1">
    <button
      type="button"
      :disabled="problem !== null"
      :title="problem ?? 'Starts it now'"
      :class="buttonClass"
      @click="void simStore.fireAction(itemId, { kind: 'light' })"
    >
      <IconFlame class="size-4" /> Light
    </button>
    <button
      type="button"
      :disabled="!live?.burning"
      title="Puts it out at once"
      :class="buttonClass"
      @click="void simStore.fireAction(itemId, { kind: 'put_out' })"
    >
      <IconFire class="size-4" /> Put out
    </button>
    <button
      v-if="kind === 'fire' || kind === 'smoke'"
      type="button"
      :disabled="!live?.burning || live.smoke >= 1"
      title="Makes it smoke more"
      :class="buttonClass"
      @click="void simStore.fireAction(itemId, { kind: 'more_smoke' })"
    >
      <IconSmoke class="size-4" /> More smoke
    </button>
  </div>
</template>
