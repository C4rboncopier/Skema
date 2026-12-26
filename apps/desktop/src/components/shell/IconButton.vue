<script setup lang="ts">
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

/** A round icon button with a name and a tooltip. Set `large` in the run dock. */
withDefaults(
  defineProps<{
    label: string
    /** Tooltip text; the label when left out. */
    tip?: string
    side?: 'top' | 'bottom' | 'left' | 'right'
    disabled?: boolean
    active?: boolean
    large?: boolean
  }>(),
  { tip: undefined, side: 'top', disabled: false, active: undefined, large: false },
)
defineOptions({ inheritAttrs: false })
</script>

<template>
  <Tooltip>
    <TooltipTrigger as-child>
      <span class="inline-flex">
        <button
          type="button"
          v-bind="$attrs"
          :aria-label="label"
          :aria-pressed="active"
          :disabled="disabled"
          :class="[
            'inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-35 [&_svg]:size-[17px]',
            large ? 'size-10' : 'size-8',
            active
              ? 'bg-brand text-on-ink'
              : 'text-skema-text enabled:hover:bg-skema-subtle enabled:active:bg-skema-border',
          ]"
        >
          <slot />
        </button>
      </span>
    </TooltipTrigger>
    <TooltipContent :side="side">{{ tip ?? label }}</TooltipContent>
  </Tooltip>
</template>
