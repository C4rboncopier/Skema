<script setup lang="ts">
import type { SelectTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { IconDown } from '@/icons'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import { SelectIcon, SelectTrigger, useForwardProps } from 'reka-ui'

const props = defineProps<SelectTriggerProps & { class?: HTMLAttributes['class'] }>()
const delegatedProps = reactiveOmit(props, 'class')
const forwarded = useForwardProps(delegatedProps)
</script>

<template>
  <SelectTrigger
    data-slot="select-trigger"
    v-bind="forwarded"
    :class="
      cn(
        'flex h-7 w-full items-center justify-between gap-1.5 rounded-md border border-skema-border bg-skema-panel px-2 text-xs text-skema-text transition-colors outline-none hover:border-skema-border-strong focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-50',
        props.class,
      )
    "
  >
    <slot />
    <SelectIcon as-child>
      <IconDown class="size-4 shrink-0 text-skema-muted" />
    </SelectIcon>
  </SelectTrigger>
</template>
