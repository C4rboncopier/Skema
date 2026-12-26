<script setup lang="ts">
import { computed } from 'vue'
import type { SimTopicState } from '@/sim/simTypes'
import { buildTopicTree, formatNetTime } from '@/services/networkFormat'

const props = defineProps<{ topics: readonly SimTopicState[] }>()

const rows = computed(() => buildTopicTree(props.topics))
</script>

<template>
  <ul role="tree" aria-label="Topics" class="space-y-px">
    <li
      v-for="row in rows"
      :key="row.path"
      role="treeitem"
      :aria-label="row.path"
      :title="row.path"
      class="flex items-baseline gap-1.5 rounded px-1.5 py-0.5 text-xs hover:bg-skema-subtle"
      :style="{ paddingLeft: `${6 + row.depth * 12}px` }"
    >
      <span
        :class="[
          'min-w-0 shrink truncate font-mono',
          row.topic ? 'text-skema-text' : 'text-skema-muted',
        ]"
      >
        {{ row.name }}
      </span>
      <template v-if="row.topic">
        <span
          class="min-w-0 flex-1 truncate text-right font-mono font-semibold text-skema-text"
          data-testid="topic-value"
        >
          {{ row.topic.payload }}
        </span>
        <span
          v-if="row.topic.retained"
          title="Retained"
          class="shrink-0 rounded bg-brand-subtle px-1 text-xs font-semibold text-brand"
        >
          retained
        </span>
        <span class="shrink-0 font-mono text-xs text-skema-muted">
          {{ formatNetTime(row.topic.atNs) }}
        </span>
      </template>
    </li>
  </ul>
</template>
