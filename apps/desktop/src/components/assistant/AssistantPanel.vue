<script setup lang="ts">
import PanelHead from '@/components/shell/PanelHead.vue'
import { computed, nextTick, ref, watch } from 'vue'
import { usePlatform } from '@skema/ui'
import { IconFile, IconSend, IconStop, IconPencil, IconClose, IconSettings } from '@/icons'
import ChatMessage from '@/components/assistant/ChatMessage.vue'
import ConnectedAppCard from '@/components/assistant/ConnectedAppCard.vue'
import { Button } from '@/components/ui/button'
import { CHIP_LABELS } from '@/services/ai/contextBuilder'
import { readDroppedDatasheet } from '@/services/ai/datasheet'
import { useAiSettingsStore } from '@/stores/aiSettings'
import { useAssistantStore } from '@/stores/assistant'
import { useEditorStore } from '@/stores/editor'
import { useMcpStore } from '@/stores/mcp'
import type { ContextChipId } from '@/types/assistant'

/** The Assistant panel (steps 6.3, 6.4, 6.6): replaces the Inspector on the right while open. */
const platform = usePlatform()
const assistant = useAssistantStore()
const ai = useAiSettingsStore()
const editorStore = useEditorStore()
const mcp = useMcpStore()

const input = ref('')
const log = ref<HTMLElement | null>(null)
const ALL_CHIPS: ContextChipId[] = ['selection', 'wiring', 'serial', 'terminal', 'compile', 'code']
const missingChips = computed(() => ALL_CHIPS.filter((c) => !assistant.activeChips.includes(c)))

const EXAMPLES = [
  "Why isn't my LED blinking?",
  'Add a DHT22 to my ESP32 and print the temperature',
  'Explain this compile error',
]

const MODE_HINTS = {
  explain: 'Answers questions. Never changes your project.',
  suggest: 'Proposes changes. You choose what to apply.',
} as const

/** Until a model is set up the panel offers the ways to do that. */
const chatReady = computed(() => ai.loaded && ai.ready)
const appConnected = computed(() => mcp.connections.length > 0)

void ai.refresh(platform)

const WAYS = [
  {
    id: 'local',
    title: 'On this computer',
    text: 'A model in Ollama. Free, private, and it works without internet.',
    button: 'Use Ollama',
    testId: 'assistant-use-local',
    start: () => void useLocalModel(),
  },
  {
    id: 'key',
    title: 'With your own key',
    text: 'Claude, Gemini, OpenAI, OpenRouter, Groq, Mistral, DeepSeek or another server.',
    button: 'Add a key',
    testId: 'assistant-add-key',
    start: openKeySettings,
  },
  {
    id: 'app',
    title: 'From your Claude app',
    text: 'Chat in Claude Desktop or Claude Code with the plan you have. Changes appear here.',
    button: 'Connect the app',
    testId: 'assistant-connect-app',
    start: () => mcp.openDialog(),
  },
]

const lookingForOllama = ref(false)
/** One click when Ollama is there; Settings, with the reason, when it is not. */
async function useLocalModel() {
  lookingForOllama.value = true
  await ai.setService(platform, 'ollama')
  lookingForOllama.value = false
  if (!ai.ready || ai.check.state === 'error') openAiSettings()
}

watch(
  () => assistant.entries.map((e) => e.text.length + (e.proposal?.status ?? '')).join(),
  async () => {
    await nextTick()
    log.value?.scrollTo({ top: log.value.scrollHeight })
  },
)

async function submit(text = input.value) {
  if (!text.trim() && assistant.attachment) text = 'Make a part from this datasheet.'
  if (!text.trim() || assistant.busy) return
  input.value = ''
  await assistant.send(platform, text)
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    void submit()
  }
}

const dropNotice = ref<string | null>(null)
const dragging = ref(false)

const NO_PDF = 'Only Claude can read a PDF here. Paste the pin table as text instead.'
watch(
  () => ai.service.format,
  (format) => {
    if (format === 'messages' || !assistant.attachment) return
    assistant.attachDatasheet(null)
    dropNotice.value = NO_PDF
  },
)

/** A PDF dropped on the input is read as a datasheet; a link is not fetched (step 6.8). */
async function onDrop(e: DragEvent) {
  dragging.value = false
  if (!e.dataTransfer) return
  const dropped = await readDroppedDatasheet({
    files: e.dataTransfer.files,
    getData: (type) => e.dataTransfer?.getData(type) ?? '',
  })
  if (dropped.kind === 'pdf' && ai.service.format !== 'messages') {
    dropNotice.value = NO_PDF
  } else if (dropped.kind === 'pdf') {
    assistant.attachDatasheet({ name: dropped.name, base64: dropped.base64 })
    dropNotice.value =
      assistant.mode === 'suggest' ? null : 'Switch to Suggest mode to make a part from it.'
  } else if (dropped.kind === 'link') {
    dropNotice.value =
      'Skema does not open links. Paste the pin table or the text of the datasheet into the message instead.'
  } else {
    dropNotice.value = dropped.message
  }
}

function openKeySettings() {
  if (ai.service.key === 'none') void ai.setService(platform, 'anthropic')
  openAiSettings()
}

function openAiSettings() {
  editorStore.setSettingsOpen(true, 'ai')
}
</script>

<template>
  <section
    aria-label="Assistant"
    class="flex h-full w-full flex-col overflow-hidden bg-skema-panel"
    data-testid="assistant-panel"
  >
    <PanelHead
      title="Assistant"
      :note="chatReady ? `${ai.modelName}, ${ai.service.name}` : 'Choose how it runs'"
    >
      <template #actions>
        <button
          v-if="chatReady"
          type="button"
          aria-label="Change the model"
          title="Change the model"
          class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          data-testid="assistant-change-model"
          @click="openAiSettings"
        >
          <IconSettings class="size-[17px]" />
        </button>
        <button
          v-if="chatReady"
          type="button"
          aria-label="New chat"
          title="New chat"
          class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text"
          data-testid="new-chat"
          @click="assistant.newChat()"
        >
          <IconPencil class="size-[17px]" />
        </button>
      </template>
    </PanelHead>

    <!-- Nothing set up: the connected AI app, or the ways to start. -->
    <div
      v-if="ai.loaded && !ai.ready"
      class="flex flex-1 flex-col overflow-y-auto"
      data-testid="assistant-no-key"
    >
      <template v-if="appConnected">
        <ConnectedAppCard />
        <p class="mt-auto border-t border-skema-border p-3 text-xs text-skema-muted">
          Want to chat in this panel instead?
          <button
            type="button"
            class="font-medium text-brand hover:underline"
            data-testid="assistant-add-key"
            @click="openAiSettings"
          >
            Choose a model
          </button>
        </p>
      </template>
      <div v-else class="space-y-5 px-4 py-2">
        <div v-for="way in WAYS" :key="way.id" class="space-y-1.5">
          <h3 class="text-[13.5px] font-semibold text-skema-text">{{ way.title }}</h3>
          <p class="text-[13px] leading-relaxed text-skema-muted">{{ way.text }}</p>
          <Button
            size="sm"
            :variant="way.id === 'local' ? 'default' : 'outline'"
            :disabled="way.id === 'local' && lookingForOllama"
            :data-testid="way.testId"
            @click="way.start()"
          >
            {{ way.id === 'local' && lookingForOllama ? 'Looking for Ollama…' : way.button }}
          </Button>
        </div>
      </div>
    </div>

    <template v-else-if="chatReady">
      <ConnectedAppCard v-if="appConnected" compact />
      <div class="border-b border-skema-border px-4 pb-2">
        <div class="flex items-center gap-1" role="group" aria-label="Mode">
          <button
            v-for="m in ['explain', 'suggest'] as const"
            :key="m"
            type="button"
            :aria-pressed="assistant.mode === m"
            :data-testid="`mode-${m}`"
            :class="[
              'h-8 rounded-full px-3 text-[13.5px] font-medium capitalize transition-colors',
              assistant.mode === m
                ? 'bg-skema-subtle text-skema-text'
                : 'text-skema-muted hover:text-skema-text',
            ]"
            @click="assistant.setMode(m)"
          >
            {{ m }}
          </button>
        </div>
        <p class="mt-1 text-[13px] text-skema-muted" data-testid="mode-hint">
          {{ MODE_HINTS[assistant.mode] }}
        </p>
      </div>
      <div ref="log" class="flex-1 space-y-2 overflow-y-auto p-3" data-testid="assistant-log">
        <div
          v-if="assistant.entries.length === 0"
          class="space-y-1.5 pt-4"
          data-testid="assistant-empty"
        >
          <p class="mb-2 text-xs text-skema-muted">Ask about your circuit, or try:</p>
          <button
            v-for="example in EXAMPLES"
            :key="example"
            type="button"
            class="block w-full rounded-lg border border-skema-border px-3 py-2 text-left text-xs text-skema-text hover:bg-skema-subtle"
            @click="void submit(example)"
          >
            {{ example }}
          </button>
        </div>
        <ChatMessage v-for="entry in assistant.entries" :key="entry.id" :entry="entry" />
      </div>

      <div class="border-t border-skema-border p-2">
        <div class="mb-1.5 flex flex-wrap items-center gap-1" data-testid="context-chips">
          <span
            v-for="chip in assistant.activeChips"
            :key="chip"
            class="inline-flex items-center gap-1 rounded-full bg-skema-subtle px-2 py-0.5 text-xs text-skema-text"
          >
            {{ CHIP_LABELS[chip] }}
            <button
              type="button"
              :aria-label="`Remove ${CHIP_LABELS[chip]}`"
              class="text-skema-muted hover:text-skema-text"
              @click="assistant.removeChip(chip)"
            >
              <IconClose class="size-3.5" />
            </button>
          </span>
          <select
            v-if="missingChips.length"
            aria-label="Add context"
            class="h-5 rounded-full border border-skema-border-strong bg-skema-panel px-1 text-xs text-skema-muted"
            @change="
              (e) => {
                const el = e.target as HTMLSelectElement
                if (el.value) assistant.addChip(el.value as ContextChipId)
                el.value = ''
              }
            "
          >
            <option value="">+ Add context</option>
            <option v-for="c in missingChips" :key="c" :value="c">{{ CHIP_LABELS[c] }}</option>
          </select>
        </div>
        <div v-if="assistant.attachment" class="mb-1.5" data-testid="datasheet-chip">
          <span
            class="inline-flex max-w-full items-center gap-1 rounded-full bg-skema-subtle px-2 py-0.5 text-xs text-skema-text"
          >
            <IconFile class="size-3.5 shrink-0" />
            <span class="truncate">{{ assistant.attachment.name }}</span>
            <button
              type="button"
              aria-label="Remove datasheet"
              class="text-skema-muted hover:text-skema-text"
              @click="assistant.attachDatasheet(null)"
            >
              <IconClose class="size-3.5" />
            </button>
          </span>
        </div>
        <p v-if="dropNotice" class="mb-1.5 text-xs text-skema-muted" data-testid="drop-notice">
          {{ dropNotice }}
        </p>
        <div class="flex items-end gap-1.5">
          <textarea
            v-model="input"
            rows="2"
            :placeholder="
              ai.service.format === 'messages'
                ? 'Ask, or drop a PDF datasheet here'
                : 'Ask about your project'
            "
            :class="[
              'min-h-12 flex-1 resize-none rounded-md border bg-skema-panel p-2 text-xs text-skema-text outline-none focus:border-brand',
              dragging ? 'border-brand' : 'border-skema-border-strong',
            ]"
            data-testid="assistant-input"
            @keydown="onKey"
            @dragover.prevent="dragging = true"
            @dragleave="dragging = false"
            @drop.prevent="void onDrop($event)"
          />
          <Button
            v-if="assistant.busy"
            size="icon"
            variant="outline"
            aria-label="Stop"
            @click="assistant.cancel()"
          >
            <IconStop class="size-4" />
          </Button>
          <Button
            v-else
            size="icon"
            aria-label="Send"
            :disabled="!input.trim() && !assistant.attachment"
            data-testid="assistant-send"
            @click="void submit()"
          >
            <IconSend class="size-4" />
          </Button>
        </div>
      </div>
    </template>
  </section>
</template>
