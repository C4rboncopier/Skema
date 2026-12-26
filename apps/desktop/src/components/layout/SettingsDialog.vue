<script setup lang="ts">
import SkemaLoader from '@/components/brand/SkemaLoader.vue'
import { computed, watch } from 'vue'
import {
  IconCheck,
  IconSuccess,
  IconDownload,
  IconSpinner,
  IconRefresh,
  IconTrash,
  IconClose,
} from '@/icons'
import PillTabs from '@/components/shell/PillTabs.vue'
import HelpLink from '@/components/common/HelpLink.vue'
import { usePlatform, type BoardCoreId } from '@skema/ui'
import HardwareSettingsSection from '@/components/hardware/HardwareSettingsSection.vue'
import AiSettingsSection from '@/components/assistant/AiSettingsSection.vue'
import AccountSettingsSection from '@/components/account/AccountSettingsSection.vue'
import { GRAPHICS_SETTING_OPTIONS } from '@/services/graphicsQuality'
import { canUpdate, formatDiskSize, isListedInSettings } from '@/services/toolchainService'
import { useCloudSyncStore } from '@/stores/cloudSync'
import { useCompilerStore } from '@/stores/compiler'
import { useEditorStore } from '@/stores/editor'
import { useGraphicsStore } from '@/stores/graphics'
import { useThemeStore } from '@/stores/theme'
import { THEME_OPTIONS } from '@/services/theme'
import PrivacySwitches from '@/components/onboarding/PrivacySwitches.vue'
import { usePrivacyStore } from '@/stores/privacy'
import type { SettingsSection } from '@/types/layout'

const platform = usePlatform()
const editorStore = useEditorStore()
const compilerStore = useCompilerStore()
const graphicsStore = useGraphicsStore()
const themeStore = useThemeStore()
const privacyStore = usePrivacyStore()

/** Tabs of the Settings dialog: Compilers (Phase 2, step 2.10) and Graphics (step 3.10). */
const SECTIONS: readonly { id: SettingsSection; label: string }[] = [
  { id: 'compilers', label: 'Compilers' },
  { id: 'ai', label: 'AI' },
  { id: 'graphics', label: 'Graphics' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'privacy', label: 'Privacy' },
  { id: 'account', label: 'Account' },
]

watch(
  () => editorStore.settingsOpen,
  (open) => {
    if (open) {
      void compilerStore.refreshInstalledCores(platform)
    }
  },
)

/** The old arduino-cli ESP32 core only shows while installed, so it can be removed. */
const listedCores = computed(() => compilerStore.installedCores.filter(isListedInSettings))

const totalDiskBytes = computed(() =>
  compilerStore.installedCores.reduce((sum, c) => sum + (c.installed ? c.sizeBytes : 0), 0),
)

const cloudSync = useCloudSyncStore()
const accountStorageText = computed(() => cloudSync.storageText)

function close() {
  if (compilerStore.activeCoreActionId) return
  editorStore.setSettingsOpen(false)
}

async function onInstall(coreId: BoardCoreId) {
  await compilerStore.installCore(platform, coreId)
}

async function onUpdate(coreId: BoardCoreId) {
  await compilerStore.updateCore(platform, coreId)
}

async function onRemove(coreId: BoardCoreId) {
  await compilerStore.removeCore(platform, coreId)
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="editorStore.settingsOpen"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="skema-settings-title"
      @pointerdown.self="close"
    >
      <div
        class="flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-xl bg-skema-panel shadow-float"
      >
        <!-- Header -->
        <div class="flex items-center justify-between pt-4 pr-3 pb-1.5 pl-5">
          <h2 id="skema-settings-title" class="text-[19px] font-bold text-skema-text">Settings</h2>
          <button
            type="button"
            aria-label="Close settings"
            :disabled="Boolean(compilerStore.activeCoreActionId)"
            class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text disabled:opacity-40"
            @click="close"
          >
            <IconClose class="size-[17px]" />
          </button>
        </div>
        <PillTabs
          :tabs="SECTIONS"
          :model-value="editorStore.settingsSection"
          label="Settings sections"
          test-id="settings-tab"
          class="border-b border-skema-border"
          @update:model-value="editorStore.setSettingsSection($event)"
        />

        <!-- Body: Compilers -->
        <div
          v-if="editorStore.settingsSection === 'compilers'"
          class="flex-1 space-y-3 overflow-y-auto p-4"
        >
          <div
            class="flex items-center justify-between rounded-lg border border-skema-border bg-skema-subtle/40 px-3 py-2 text-xs"
          >
            <div class="flex items-center gap-2 text-skema-text">
              <IconSuccess
                v-if="compilerStore.toolchainStatus?.ready"
                class="size-4 text-status-run"
              />
              <span class="font-medium">
                {{
                  compilerStore.toolchainStatus?.ready
                    ? 'Ready, works offline'
                    : 'Local compiler initializing'
                }}
              </span>
              <span
                v-if="compilerStore.toolchainStatus?.cliVersion"
                class="tabular-nums text-xs text-skema-muted"
              >
                arduino-cli {{ compilerStore.toolchainStatus.cliVersion }}
              </span>
            </div>
            <span class="tabular-nums text-xs text-skema-muted">
              Disk use: {{ formatDiskSize(totalDiskBytes) }}
            </span>
          </div>

          <div
            v-if="compilerStore.coreActionError"
            role="alert"
            class="rounded-md border border-status-error/40 bg-status-error/10 px-3 py-2 text-xs text-status-error"
          >
            {{ compilerStore.coreActionError }}
            <HelpLink :to="{ topic: 'compile' }" about="failed downloads" class="ml-1" />
          </div>

          <div
            v-if="compilerStore.activeCoreActionId && compilerStore.toolchainProgress"
            class="rounded-md border border-skema-border bg-skema-subtle/50 p-3"
          >
            <div class="flex items-center justify-between text-xs text-skema-text">
              <span class="flex items-center gap-1.5 font-medium">
                <SkemaLoader :size="24" label="Downloading" />
                {{ compilerStore.toolchainProgress.message }}
              </span>
              <span class="tabular-nums text-xs text-skema-muted">
                {{ compilerStore.toolchainProgress.percent }} %
              </span>
            </div>
            <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-skema-border">
              <div
                class="h-full rounded-full bg-brand transition-all duration-150"
                :style="{ width: `${compilerStore.toolchainProgress.percent}%` }"
              />
            </div>
          </div>

          <div class="divide-y divide-skema-border rounded-lg border border-skema-border">
            <div
              v-for="core in listedCores"
              :key="core.id"
              class="flex items-center justify-between gap-3 px-3.5 py-3"
            >
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-semibold text-skema-text">{{ core.name }}</span>
                  <span
                    v-if="core.bundled"
                    class="rounded bg-skema-subtle px-1.5 py-0.5 text-xs font-medium text-skema-muted"
                  >
                    Bundled
                  </span>
                  <span
                    v-if="core.installed && core.version"
                    class="tabular-nums text-xs text-skema-muted"
                  >
                    v{{ core.version }}
                  </span>
                  <span v-else class="text-xs text-skema-muted">Not installed</span>
                </div>
                <div class="mt-0.5 flex items-center gap-3 tabular-nums text-xs text-skema-muted">
                  <span>{{ core.id }}</span>
                  <span v-if="core.installed">Disk: {{ formatDiskSize(core.sizeBytes) }}</span>
                  <span v-else>~{{ core.approxDownloadMb }} MB download</span>
                </div>
              </div>

              <div class="flex shrink-0 items-center gap-1.5">
                <template v-if="core.installed">
                  <button
                    v-if="canUpdate(core.id)"
                    type="button"
                    :disabled="Boolean(compilerStore.activeCoreActionId)"
                    class="inline-flex h-8 items-center gap-1 rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] font-medium text-skema-text transition-colors hover:bg-skema-subtle disabled:cursor-not-allowed disabled:opacity-50"
                    @click="void onUpdate(core.id)"
                  >
                    <IconSpinner
                      v-if="compilerStore.activeCoreActionId === core.id"
                      class="size-3.5 animate-spin"
                    />
                    <IconRefresh v-else class="size-3.5 text-skema-muted" />
                    <span>Update</span>
                  </button>
                  <button
                    type="button"
                    :disabled="Boolean(compilerStore.activeCoreActionId)"
                    class="inline-flex h-8 items-center gap-1 rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] font-medium text-status-error transition-colors hover:bg-status-error/10 disabled:cursor-not-allowed disabled:opacity-50"
                    @click="void onRemove(core.id)"
                  >
                    <IconTrash class="size-3.5" />
                    <span>Remove</span>
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  :disabled="Boolean(compilerStore.activeCoreActionId)"
                  class="inline-flex h-8 items-center gap-1 rounded-full bg-brand px-3 text-[13px] font-medium text-on-ink transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
                  @click="void onInstall(core.id)"
                >
                  <IconSpinner
                    v-if="compilerStore.activeCoreActionId === core.id"
                    class="size-3.5 animate-spin"
                  />
                  <IconDownload v-else class="size-3.5" />
                  <span>Install</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Body: AI (Phase 6, step 6.2) -->
        <AiSettingsSection v-else-if="editorStore.settingsSection === 'ai'" />

        <!-- Body: Hardware (Real Boards over USB, ADR-085) -->
        <HardwareSettingsSection v-else-if="editorStore.settingsSection === 'hardware'" />

        <!-- Body: Graphics (World and Custom Parts v1 F, ADR-027) -->
        <section
          v-else-if="editorStore.settingsSection === 'graphics'"
          aria-labelledby="settings-graphics-heading"
          class="flex-1 space-y-2 overflow-y-auto p-4"
        >
          <h3 id="settings-theme-heading" class="text-[13px] font-medium text-skema-text">Theme</h3>
          <div
            role="radiogroup"
            aria-labelledby="settings-theme-heading"
            class="mb-5 inline-flex gap-1 rounded-full bg-skema-subtle p-1"
          >
            <button
              v-for="option in THEME_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="themeStore.setting === option.value"
              :data-testid="`theme-${option.value}`"
              :class="[
                'h-7 rounded-full px-3 text-xs font-medium transition-colors',
                themeStore.setting === option.value
                  ? 'bg-brand text-on-ink'
                  : 'text-skema-muted hover:text-skema-text',
              ]"
              @click="themeStore.setSetting(option.value)"
            >
              {{ option.label }}
            </button>
          </div>
          <div class="flex items-baseline justify-between">
            <h3 id="settings-graphics-heading" class="text-[13px] font-medium text-skema-text">
              Quality
            </h3>
            <span class="text-xs text-skema-muted tabular-nums"
              >Now: {{ graphicsStore.label }}, {{ editorStore.fps }} fps</span
            >
          </div>
          <p class="text-xs text-skema-muted">
            Changes how the 3D view looks and how fast it draws. It never changes simulation
            results.
          </p>

          <div role="radiogroup" aria-labelledby="settings-graphics-heading" class="space-y-1.5">
            <button
              v-for="option in GRAPHICS_SETTING_OPTIONS"
              :key="option.value"
              type="button"
              role="radio"
              :aria-checked="graphicsStore.setting === option.value"
              :data-testid="`graphics-${option.value}`"
              :class="[
                'flex w-full items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors',
                graphicsStore.setting === option.value
                  ? 'border-brand bg-brand-subtle'
                  : 'border-skema-border hover:bg-skema-subtle',
              ]"
              @click="graphicsStore.setSetting(option.value)"
            >
              <span
                :class="[
                  'mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-full border',
                  graphicsStore.setting === option.value
                    ? 'border-brand bg-brand text-on-ink'
                    : 'border-skema-border-strong',
                ]"
                aria-hidden="true"
              >
                <IconCheck v-if="graphicsStore.setting === option.value" class="size-2.5" />
              </span>
              <span class="min-w-0">
                <span class="block text-xs font-medium text-skema-text">
                  {{ option.label }}
                  <span v-if="option.value === 'auto'" class="font-normal text-skema-muted">
                    (default)
                  </span>
                </span>
                <span class="block text-xs leading-snug text-skema-muted">
                  {{ option.description }}
                </span>
              </span>
            </button>
          </div>
        </section>

        <!-- Body: Privacy (Phase 7 step 7.5, ADR-069) -->
        <section
          v-else-if="editorStore.settingsSection === 'privacy'"
          aria-labelledby="settings-privacy-heading"
          class="flex-1 space-y-3 overflow-y-auto p-4"
        >
          <h3 id="settings-privacy-heading" class="text-[13px] font-medium text-skema-text">
            Help improve Skema
          </h3>
          <p class="text-xs text-skema-muted">
            Both are off until you turn them on. Nothing about your projects or code is ever sent.
          </p>
          <PrivacySwitches />
          <p v-if="!privacyStore.endpointsConfigured" class="text-xs text-skema-muted">
            This build has no reporting address set, so nothing is sent even when these are on.
          </p>
        </section>

        <!-- Body: Account (Accounts and Cloud v1 A, step 4.2) -->
        <AccountSettingsSection v-else :storage-text="accountStorageText" />

        <!-- Footer -->
        <div class="flex items-center justify-end border-t border-skema-border px-4 py-3">
          <button
            type="button"
            :disabled="Boolean(compilerStore.activeCoreActionId)"
            class="inline-flex h-8 items-center rounded-full border border-skema-border bg-skema-panel px-3 text-[13px] font-medium text-skema-text transition-colors hover:bg-skema-subtle disabled:opacity-50"
            @click="close"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
