<script setup lang="ts">
import {
  IconBook,
  IconGauge,
  IconHelp,
  IconLesson,
  IconInfo,
  IconFeedback,
  IconTour,
} from '@/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useEditorStore } from '@/stores/editor'
import { useOnboardingStore } from '@/stores/onboarding'
import { usePrivacyStore } from '@/stores/privacy'

/** Help: the manual, the lesson, the tour, feedback (Phase 7 UI v1 section F, Links to the Manual v1). */
const onboarding = useOnboardingStore()
const editor = useEditorStore()
const privacy = usePrivacyStore()

function openFeedback() {
  onboarding.feedbackOpen = true
  privacy.track('feedback_opened')
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        aria-label="Help"
        data-testid="top-bar-help"
        class="inline-flex size-8 items-center justify-center rounded-full text-skema-muted transition-colors hover:bg-skema-subtle hover:text-skema-text data-[state=open]:bg-skema-subtle"
      >
        <IconHelp class="size-[17px]" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-60">
      <DropdownMenuItem data-testid="help-pages" @select="onboarding.openHelp()">
        <IconBook class="size-[17px] shrink-0 text-skema-muted" />
        <span>Help pages</span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="help-lesson" @select="onboarding.openLesson()">
        <IconLesson class="size-[17px] shrink-0 text-skema-muted" />
        <span>Build a smart room in 15 minutes</span>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="help-tour" @select="onboarding.restartTour()">
        <IconTour class="size-[17px] shrink-0 text-skema-muted" />
        <span>Restart the tour</span>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="help-feedback" @select="openFeedback()">
        <IconFeedback class="size-[17px] shrink-0 text-skema-muted" />
        <span>Send feedback…</span>
      </DropdownMenuItem>
      <DropdownMenuItem data-testid="help-diagnostics" @select="editor.setDiagnosticsOpen(true)">
        <IconGauge class="size-[17px] shrink-0 text-skema-muted" />
        <span>Diagnostics</span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="help-about" @select="onboarding.aboutOpen = true">
        <IconInfo class="size-[17px] shrink-0 text-skema-muted" />
        <span>About Skema</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
