<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { IconEye, IconEyeOff, IconSpinner } from '@/icons'
import { usePlatform } from '@skema/ui'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { leavesComputer, type ServiceId } from '@/services/ai/services'
import { useAiSettingsStore } from '@/stores/aiSettings'
import { useEditorStore } from '@/stores/editor'
import { useMcpStore } from '@/stores/mcp'

/** Settings, AI: a model on this computer, a service with one's own key, or one's own AI app. */
const platform = usePlatform()
const ai = useAiSettingsStore()
const mcp = useMcpStore()
const editorStore = useEditorStore()

const draft = ref('')
const reveal = ref(false)
const address = ref(ai.address)
const search = ref('')

const GROUPS = [
  { title: 'On your own computer', ids: ['ollama', 'custom'] },
  {
    title: 'With your own key',
    ids: ['anthropic', 'gemini', 'openai', 'openrouter', 'groq', 'mistral', 'deepseek'],
  },
] as const satisfies readonly { title: string; ids: readonly ServiceId[] }[]
const nameOf = (id: ServiceId) => ai.services.find((s) => s.id === id)!.name

/** OpenRouter alone has hundreds of models. */
const isLong = computed(() => ai.models.length > 30)
const shownModels = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
  return ai.models.filter(
    (m) =>
      m.id === ai.model || words.every((w) => `${m.displayName} ${m.id}`.toLowerCase().includes(w)),
  )
})

const privacy = computed(() => {
  if (leavesComputer(ai.service, ai.model)) {
    return "This model runs on Ollama's computers. Your questions and the project go there."
  }
  if (ai.service.id === 'ollama') {
    return 'Free, and works without internet. Your questions stay on this computer.'
  }
  const cost =
    ai.service.key === 'needed' ? ` ${ai.service.company} bills you for what you use.` : ''
  return `Your questions, and the parts of the project they are about, go to ${ai.service.company}.${cost}`
})

function clearDrafts() {
  draft.value = ''
  reveal.value = false
  search.value = ''
  address.value = ai.address
}

onMounted(async () => {
  await ai.refresh(platform)
  if (ai.models.length === 0 && (ai.hasKey || ai.service.key === 'none')) await ai.connect(platform)
})
watch(() => ai.serviceId, clearDrafts)
// Never keep a pasted key around after the dialog closes.
watch(
  () => editorStore.settingsOpen,
  (open) => !open && clearDrafts(),
)

async function onSave() {
  const key = draft.value
  draft.value = ''
  reveal.value = false
  // The key belongs to the address on the screen, also before Connect was pressed.
  if (ai.service.id === 'custom' && address.value.trim() !== ai.address) {
    await ai.setAddress(platform, address.value)
  }
  await ai.saveKey(platform, key)
}
</script>

<template>
  <section class="flex-1 space-y-5 overflow-y-auto p-4" data-testid="settings-ai">
    <div class="space-y-3" role="radiogroup" aria-label="AI service">
      <div v-for="group in GROUPS" :key="group.title" class="space-y-1.5">
        <h3 class="text-[13.5px] font-semibold text-skema-text">{{ group.title }}</h3>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="id in group.ids"
            :key="id"
            type="button"
            role="radio"
            :aria-checked="ai.serviceId === id"
            :data-testid="`ai-service-${id}`"
            :class="[
              'h-8 rounded-full border px-3 text-[13px] font-medium transition-colors duration-100',
              ai.serviceId === id
                ? 'border-brand bg-brand text-on-ink'
                : 'border-skema-border-strong text-skema-text hover:bg-skema-subtle',
            ]"
            @click="void ai.setService(platform, id)"
          >
            {{ nameOf(id) }}
          </button>
        </div>
      </div>
      <p class="text-[13px] leading-relaxed text-skema-muted" data-testid="ai-privacy">
        {{ privacy }}
      </p>
    </div>

    <form
      v-if="ai.service.address"
      class="space-y-1.5"
      @submit.prevent="void ai.setAddress(platform, address)"
    >
      <label for="ai-address" class="text-[13.5px] font-medium text-skema-text">Address</label>
      <div class="flex items-center gap-1.5">
        <Input
          id="ai-address"
          v-model="address"
          autocomplete="off"
          spellcheck="false"
          :placeholder="ai.service.address"
          class="h-8 flex-1 text-[13px]"
          data-testid="ai-address"
        />
        <Button type="submit" size="sm" variant="outline" data-testid="ai-connect">Connect</Button>
      </div>
      <p v-if="ai.serviceId === 'custom'" class="text-xs text-skema-muted">
        LM Studio, llama.cpp, vLLM, or anything else that speaks OpenAI's format.
      </p>
    </form>

    <div v-if="ai.service.key !== 'none'" class="space-y-1.5">
      <div class="flex items-baseline justify-between gap-3">
        <label for="ai-key" class="text-[13.5px] font-medium text-skema-text">
          {{ ai.service.key === 'optional' ? 'API key, if it needs one' : 'API key' }}
        </label>
        <button
          v-if="ai.service.keyPage && !ai.hasKey"
          type="button"
          class="text-[13px] font-medium text-brand hover:underline"
          data-testid="ai-get-key"
          @click="void platform.openExternalUrl(ai.service.keyPage)"
        >
          Get a key
        </button>
      </div>
      <form class="flex items-center gap-1.5" @submit.prevent="draft.trim() && void onSave()">
        <Input
          id="ai-key"
          v-model="draft"
          :type="reveal ? 'text' : 'password'"
          autocomplete="off"
          spellcheck="false"
          :placeholder="ai.hasKey ? 'Saved. Paste a new key to replace it' : 'Paste your key'"
          class="h-8 flex-1 text-[13px]"
        />
        <button
          type="button"
          :aria-label="reveal ? 'Hide key' : 'Show key'"
          class="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-skema-muted hover:bg-skema-subtle"
          @click="reveal = !reveal"
        >
          <IconEyeOff v-if="reveal" class="size-[17px]" />
          <IconEye v-else class="size-[17px]" />
        </button>
        <Button type="submit" size="sm" :disabled="!draft.trim()" data-testid="ai-save-key">
          Save
        </Button>
      </form>
      <p class="text-xs text-skema-muted" data-testid="ai-key-place">
        {{
          ai.hasKey
            ? "Kept in your computer's keychain, never in a project."
            : "It goes in your computer's keychain, never in a project."
        }}
      </p>
      <div v-if="ai.hasKey" class="flex gap-1.5">
        <Button
          size="sm"
          variant="outline"
          :disabled="ai.check.state === 'checking'"
          data-testid="ai-test-key"
          @click="void ai.connect(platform)"
        >
          Test key
        </Button>
        <Button
          size="sm"
          variant="outline"
          class="text-status-error"
          data-testid="ai-remove-key"
          @click="void ai.removeKey(platform)"
        >
          Remove key
        </Button>
      </div>
    </div>

    <p
      v-if="ai.check.state === 'checking'"
      class="flex items-center gap-1.5 text-[13px] text-skema-muted"
      role="status"
    >
      <IconSpinner class="size-4 animate-spin" /> Connecting…
    </p>
    <p
      v-else-if="ai.check.state === 'ok'"
      class="text-[13px] font-medium text-status-run"
      role="status"
      data-testid="ai-check-ok"
    >
      {{ ai.check.text }}
    </p>
    <p
      v-else-if="ai.check.state === 'error'"
      class="text-[13px] text-status-error select-text"
      role="alert"
      data-testid="ai-check-error"
    >
      {{ ai.check.text }}
    </p>

    <div v-if="ai.models.length" class="space-y-1.5">
      <label for="ai-model" class="text-[13.5px] font-medium text-skema-text">Model</label>
      <Input
        v-if="isLong"
        v-model="search"
        aria-label="Find a model"
        :placeholder="`Find one of ${ai.models.length} models`"
        class="h-8 text-[13px]"
        data-testid="ai-model-search"
      />
      <select
        id="ai-model"
        :value="ai.model"
        class="h-8 w-full rounded-md border border-skema-border-strong bg-skema-panel px-2 text-[13px] text-skema-text"
        @change="ai.setModel(($event.target as HTMLSelectElement).value)"
      >
        <option v-if="!ai.model" value="" disabled>Choose a model</option>
        <option v-for="m in shownModels" :key="m.id" :value="m.id">{{ m.displayName }}</option>
      </select>
      <p v-if="ai.service.compact" class="text-xs text-skema-muted">
        A small model answers questions well. For building whole circuits, a larger one makes fewer
        mistakes.
      </p>
    </div>

    <div class="space-y-1.5 border-t border-skema-border pt-4">
      <h3 class="text-[13.5px] font-semibold text-skema-text">Your own AI app</h3>
      <p class="text-[13px] leading-relaxed text-skema-muted">
        Claude Desktop, Claude Code and other MCP apps can work on this project too, with the plan
        you already have.
      </p>
      <Button
        size="sm"
        variant="outline"
        data-testid="ai-connect-app-button"
        @click="mcp.openDialog()"
      >
        Connect an app
      </Button>
    </div>
  </section>
</template>
