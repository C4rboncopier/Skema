<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { IconSearch } from '@/icons'
import { helpTopic, partHelp, searchHelp } from '@/services/help'
import { getCatalogPart } from '@/services/partsCatalog'
import { useOnboardingStore } from '@/stores/onboarding'

/** Help, inside the app: a list of topics beside the open one, or the page of a part. */
const onboarding = useOnboardingStore()
const query = ref('')
const page = ref<HTMLElement | null>(null)

const request = computed(() => onboarding.help)
const part = computed(() => {
  const to = request.value
  return to && 'part' in to ? partHelp(getCatalogPart(to.part)) : null
})
const topicId = computed(() => {
  const to = request.value
  return to && 'topic' in to ? to.topic : null
})
const wantedTerm = computed(() => {
  const to = request.value
  return to && 'topic' in to ? to.term : undefined
})
const topic = computed(() => helpTopic(topicId.value ?? 'start'))
const topics = computed(() => searchHelp(query.value))

watch(request, async (to) => {
  if (!to) {
    query.value = ''
    return
  }
  await nextTick()
  const marked = page.value?.querySelector('[data-wanted="true"]')
  if (marked) marked.scrollIntoView?.({ block: 'center' })
  else page.value?.scrollTo?.({ top: 0 })
})
</script>

<template>
  <Dialog :open="request !== null" @update:open="(open) => !open && onboarding.closeHelp()">
    <DialogContent
      class="flex h-[min(620px,86vh)] max-w-[min(860px,94vw)] gap-0 overflow-hidden p-0 sm:max-w-[min(860px,94vw)]"
      data-testid="help"
    >
      <nav aria-label="Help topics" class="flex w-56 shrink-0 flex-col gap-2 bg-skema-app p-3 pt-4">
        <label
          class="flex h-9 items-center gap-2 rounded-full border border-skema-border-strong bg-skema-panel px-3 text-skema-muted focus-within:border-brand"
        >
          <IconSearch class="size-4 shrink-0" />
          <input
            v-model="query"
            type="search"
            aria-label="Search help"
            placeholder="Search help"
            class="min-w-0 flex-1 bg-transparent text-skema-text outline-none"
          />
        </label>
        <ul class="min-h-0 flex-1 overflow-y-auto">
          <li v-for="item in topics" :key="item.id">
            <button
              type="button"
              :aria-current="!part && item.id === topic.id ? 'page' : undefined"
              class="w-full rounded-[10px] px-3 py-1.5 text-left font-medium text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text aria-[current=page]:bg-skema-subtle aria-[current=page]:text-skema-text"
              @click="onboarding.openHelp({ topic: item.id })"
            >
              {{ item.title }}
            </button>
          </li>
          <li v-if="topics.length === 0" class="px-3 py-2 text-skema-muted">
            Nothing found. Try one word.
          </li>
        </ul>
      </nav>

      <article
        ref="page"
        class="min-w-0 flex-1 overflow-y-auto px-8 py-7 text-[14px] leading-relaxed"
      >
        <template v-if="part">
          <DialogTitle class="text-[21px] font-bold tracking-tight">{{ part.title }}</DialogTitle>
          <DialogDescription class="mt-2 max-w-[62ch] text-skema-text">
            {{ part.description || 'No description yet.' }}
          </DialogDescription>
          <h3 class="mt-6 text-[15px] font-bold">Pins</h3>
          <dl class="mt-2 grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
            <template v-for="pin in part.pins" :key="pin.id">
              <dt class="font-semibold">{{ pin.label }}</dt>
              <dd class="text-skema-muted">{{ pin.use }}</dd>
            </template>
          </dl>
        </template>

        <template v-else>
          <DialogTitle class="text-[21px] font-bold tracking-tight">{{ topic.title }}</DialogTitle>
          <DialogDescription class="sr-only">Help page</DialogDescription>
          <template v-for="(block, i) in topic.blocks" :key="i">
            <h3 v-if="block.kind === 'heading'" class="mt-6 text-[15px] font-bold">
              {{ block.text }}
            </h3>
            <p v-else-if="block.kind === 'text'" class="mt-3 max-w-[62ch]">{{ block.text }}</p>
            <ol
              v-else-if="block.kind === 'steps'"
              class="mt-3 max-w-[62ch] list-decimal space-y-2 pl-5 marker:font-semibold marker:text-skema-muted"
            >
              <li v-for="step in block.steps" :key="step" class="pl-1.5">{{ step }}</li>
            </ol>
            <dl v-else class="mt-3 max-w-[62ch]">
              <div
                v-for="[term, meaning] in block.terms"
                :key="term"
                :data-wanted="term === wantedTerm"
                class="-mx-3 rounded-[10px] px-3 py-2 data-[wanted=true]:bg-skema-subtle"
              >
                <dt class="font-semibold">{{ term }}</dt>
                <dd class="text-skema-muted">{{ meaning }}</dd>
              </div>
            </dl>
          </template>
        </template>
      </article>
    </DialogContent>
  </Dialog>
</template>
