<script setup lang="ts">
import { IconCloudDown, IconSignOut, IconCustomPart, IconSettings } from '@/icons'
import { usePlatform } from '@skema/ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthStore } from '@/stores/auth'
import { useCloudPartsStore } from '@/stores/cloudParts'
import { useCloudSyncStore } from '@/stores/cloudSync'
import { useEditorStore } from '@/stores/editor'

/** Top bar, right side: Sign in (signed out) or the avatar menu (signed in). Step 4.2. */
const platform = usePlatform()
const auth = useAuthStore()
const editorStore = useEditorStore()
const cloud = useCloudSyncStore()
const cloudParts = useCloudPartsStore()

function showMyParts() {
  editorStore.openParts()
  cloudParts.focusMyParts()
}
</script>

<template>
  <template v-if="auth.status === 'signed-out'">
    <button
      type="button"
      data-testid="top-bar-sign-in"
      class="inline-flex h-8 items-center rounded-full border border-skema-border-strong px-3.5 text-[13.5px] font-medium text-skema-text transition-colors hover:bg-skema-subtle"
      @click="auth.openSignIn()"
    >
      Sign in
    </button>
  </template>

  <DropdownMenu v-else-if="auth.status === 'signed-in'">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        aria-label="Account menu"
        data-testid="top-bar-avatar"
        class="inline-flex size-8 items-center justify-center overflow-hidden rounded-full bg-brand text-xs font-semibold text-on-ink ring-offset-1 transition-shadow hover:ring-2 hover:ring-brand/30 data-[state=open]:ring-2 data-[state=open]:ring-brand/40"
      >
        <img
          v-if="auth.avatarSrc"
          :src="auth.avatarSrc"
          alt=""
          class="size-full object-cover"
          referrerpolicy="no-referrer"
          crossorigin="anonymous"
          @error="auth.markAvatarBroken()"
        />
        <span v-else>{{ auth.initials }}</span>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-60">
      <div class="px-2 py-1.5">
        <p class="truncate text-[13px] font-medium text-skema-text">{{ auth.displayName }}</p>
        <p class="truncate text-xs text-skema-muted">{{ auth.email }}</p>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="cloud.openFromCloudDialog(platform)">
        <IconCloudDown class="size-4 shrink-0 text-skema-muted" />
        <span>My cloud projects</span>
      </DropdownMenuItem>
      <DropdownMenuItem @select="showMyParts">
        <IconCustomPart class="size-4 shrink-0 text-skema-muted" />
        <span>My parts (cloud)</span>
      </DropdownMenuItem>
      <DropdownMenuItem @select="editorStore.setSettingsOpen(true, 'account')">
        <IconSettings class="size-4 shrink-0 text-skema-muted" />
        <span>Settings → Account</span>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem data-testid="sign-out" @select="auth.requestSignOut()">
        <IconSignOut class="size-4 shrink-0 text-skema-muted" />
        <span>Sign out</span>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
