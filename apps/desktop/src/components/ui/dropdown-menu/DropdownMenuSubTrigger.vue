<script setup lang="ts">
import type { DropdownMenuSubTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { IconRight } from '@/icons'
import { reactiveOmit } from '@vueuse/core'
import { cn } from 'cn'
import { DropdownMenuSubTrigger, useForwardProps } from 'reka-ui'

const props = defineProps<DropdownMenuSubTriggerProps & { class?: HTMLAttributes['class'] }>()
const delegatedProps = reactiveOmit(props, 'class')
const forwarded = useForwardProps(delegatedProps)
</script>

<template>
  <DropdownMenuSubTrigger
    data-slot="dropdown-menu-sub-trigger"
    v-bind="forwarded"
    :class="
      cn(
        'flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13.5px] text-skema-text outline-none select-none transition-colors data-[highlighted]:bg-skema-subtle data-[state=open]:bg-skema-subtle data-[disabled]:pointer-events-none data-[disabled]:opacity-45',
        props.class,
      )
    "
  >
    <slot />
    <IconRight class="ml-auto size-4 text-skema-muted" />
  </DropdownMenuSubTrigger>
</template>
