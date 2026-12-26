<script setup lang="ts">
import { ref, watch } from 'vue'
import { usePlatform } from '@skema/ui'
import notice from '../../../../../NOTICE.md?raw'
import SkemaLogo from '@/components/brand/SkemaLogo.vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useOnboardingStore } from '@/stores/onboarding'

/** About: version, licence and credits. The credits are NOTICE.md, so they work offline. */
const platform = usePlatform()
const onboarding = useOnboardingStore()
const version = ref('')
const creditsOpen = ref(false)

/** Markdown marks removed; the text itself stays word for word. */
const credits = notice
  .replace(/^#+ /gm, '')
  .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
  .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  .replace(/\*\*|`|<(?=https)|(?<=\S)>(?=[\s,|])/g, '')
  .replace(/^\|[-|]+\|$\n/gm, '')
  .replace(/^\| (.*) \|$/gm, (_, row: string) => row.split(' | ').join('\n    '))
  .trim()

watch(
  () => onboarding.aboutOpen,
  async (open) => {
    creditsOpen.value = false
    if (open) version.value = await platform.appVersion()
  },
)
</script>

<template>
  <Dialog :open="onboarding.aboutOpen" @update:open="(open) => (onboarding.aboutOpen = open)">
    <DialogContent class="sm:max-w-md" data-testid="about">
      <DialogHeader class="flex-row items-center gap-3 space-y-0 text-left">
        <SkemaLogo :size="44" />
        <div>
          <DialogTitle class="text-[19px] font-bold text-skema-text">Skema</DialogTitle>
          <DialogDescription class="text-skema-muted">Version {{ version }}</DialogDescription>
        </div>
      </DialogHeader>
      <pre
        v-if="creditsOpen"
        tabindex="0"
        aria-label="Credits"
        class="max-h-80 overflow-y-auto rounded-xl bg-skema-app p-4 font-sans text-xs leading-relaxed whitespace-pre-wrap text-skema-text"
        data-testid="about-credits-text"
        >{{ credits }}</pre>
      <p v-else class="text-skema-text">
        Copyright 2026 the Skema contributors and the authors named in the credits. Skema is free
        software under the GNU General Public License, version 3 (GPL-3.0-only): you may share and
        change it under the same licence. It comes with no warranty.
      </p>
      <div class="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          data-testid="about-credits"
          @click="creditsOpen = !creditsOpen"
        >
          {{ creditsOpen ? 'Back' : 'Credits' }}
        </Button>
        <Button
          variant="outline"
          size="sm"
          data-testid="about-source"
          @click="void platform.openExternalUrl('https://github.com/C4rboncopier/skema')"
        >
          Source code
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
