<script setup lang="ts">
import { CODE_THEMES } from './codeThemes'
import { useThemeStore } from '@/stores/theme'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type * as MonacoApi from 'monaco-editor/editor.js'
import type { CompileDiagnostic } from '@skema/ui'
import { loadMonaco } from './monacoLoader'

export type CodeLanguage = 'cpp' | 'python' | 'javascript'

const props = withDefaults(
  defineProps<{
    modelValue: string
    /** Editor language: Arduino C++ or Raspberry Pi Python. */
    language?: CodeLanguage
    diagnostics?: readonly CompileDiagnostic[]
    readOnly?: boolean
    revealLocation?: { line: number; column: number; seq: number } | null
  }>(),
  {
    language: 'cpp',
    diagnostics: () => [],
    readOnly: false,
    revealLocation: null,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const containerRef = ref<HTMLElement | null>(null)
const fallbackMode = ref(false)

let monacoModule: typeof MonacoApi | null = null
let editorInstance: MonacoApi.editor.IStandaloneCodeEditor | null = null
let isSyncingFromProp = false
let disposed = false

let monacoThemeRegistered = false

function applyMarkers(diagnostics: readonly CompileDiagnostic[]) {
  if (!monacoModule || !editorInstance) return
  const model = editorInstance.getModel()
  if (!model) return

  const markers: MonacoApi.editor.IMarkerData[] = diagnostics.map((d) => {
    const maxLine = model.getLineCount()
    const line = Math.min(Math.max(1, d.line), maxLine)
    const lineLength = model.getLineLength(line)
    const startCol = Math.min(Math.max(1, d.column), Math.max(1, lineLength))
    const endCol = Math.max(startCol + 1, lineLength + 1)
    return {
      severity:
        d.severity === 'warning'
          ? monacoModule!.MarkerSeverity.Warning
          : monacoModule!.MarkerSeverity.Error,
      message: d.message,
      startLineNumber: line,
      startColumn: startCol,
      endLineNumber: line,
      endColumn: endCol,
    }
  })

  monacoModule.editor.setModelMarkers(model, 'skema-arduino', markers)
}

function applyReveal(loc: { line: number; column: number } | null | undefined) {
  if (!loc || !editorInstance) return
  const model = editorInstance.getModel()
  if (!model) return
  const line = Math.min(Math.max(1, loc.line), model.getLineCount())
  const column = Math.max(1, loc.column)
  editorInstance.revealLineInCenter(line)
  editorInstance.setPosition({ lineNumber: line, column })
  editorInstance.focus()
}

const themeStore = useThemeStore()
const codeTheme = computed(() => (themeStore.dark ? 'skema-dark' : 'skema-light'))
watch(codeTheme, (name) => monacoModule?.editor.setTheme(name))

onMounted(async () => {
  const el = containerRef.value
  if (!el) return

  // In jsdom tests (no canvas/Worker), fall back cleanly to a plain monospace editor.
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    fallbackMode.value = true
    return
  }

  try {
    const monaco = await loadMonaco()
    if (disposed || !containerRef.value) return

    if (!monacoThemeRegistered) {
      for (const [name, theme] of Object.entries(CODE_THEMES))
        monaco.editor.defineTheme(name, theme)
      monacoThemeRegistered = true
    }

    monacoModule = monaco
    const editor = monaco.editor.create(containerRef.value, {
      value: props.modelValue,
      language: props.language,
      theme: codeTheme.value,
      readOnly: props.readOnly,
      automaticLayout: true,
      lineNumbers: 'on',
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontSize: 12,
      lineHeight: 20,
      fontFamily: "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace",
      tabSize: props.language === 'python' ? 4 : 2,
      insertSpaces: true,
      padding: { top: 8, bottom: 8 },
      overviewRulerBorder: false,
      renderLineHighlight: 'line',
      glyphMargin: false,
      folding: true,
    })

    editor.onDidChangeModelContent(() => {
      if (isSyncingFromProp) return
      emit('update:modelValue', editor.getValue())
    })

    editorInstance = editor
    applyMarkers(props.diagnostics)
    if (props.revealLocation) {
      applyReveal(props.revealLocation)
    }
  } catch {
    fallbackMode.value = true
  }
})

watch(
  () => props.modelValue,
  (next) => {
    if (!editorInstance) return
    if (editorInstance.getValue() === next) return
    isSyncingFromProp = true
    editorInstance.setValue(next)
    isSyncingFromProp = false
  },
)

watch(
  () => props.language,
  (language) => {
    const model = editorInstance?.getModel()
    if (!monacoModule || !model) return
    monacoModule.editor.setModelLanguage(model, language)
    model.updateOptions({ tabSize: language === 'python' ? 4 : 2 })
  },
)

watch(
  () => props.readOnly,
  (ro) => {
    editorInstance?.updateOptions({ readOnly: ro })
  },
)

watch(
  () => props.diagnostics,
  (diags) => {
    applyMarkers(diags)
  },
  { deep: true },
)

watch(
  () => props.revealLocation,
  (loc) => {
    applyReveal(loc)
  },
)

onBeforeUnmount(() => {
  disposed = true
  if (editorInstance) {
    const model = editorInstance.getModel()
    editorInstance.dispose()
    model?.dispose()
    editorInstance = null
  }
})
</script>

<template>
  <div class="relative h-full w-full overflow-hidden bg-skema-panel">
    <textarea
      v-if="fallbackMode"
      :value="modelValue"
      :readonly="readOnly"
      spellcheck="false"
      :aria-label="
        language === 'python'
          ? 'Python code editor'
          : language === 'javascript'
            ? 'Behaviour script editor'
            : 'Arduino sketch code editor'
      "
      class="h-full w-full resize-none border-0 bg-skema-panel p-3 font-mono text-xs leading-5 text-skema-text outline-none"
      @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
    />
    <div v-else ref="containerRef" class="h-full w-full" />
  </div>
</template>
