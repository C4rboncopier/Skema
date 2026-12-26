<script setup lang="ts">
/**
 * The Skema logo: the app icon (`src-tauri/icons/app-icon.svg`), standing still. For the
 * animated version shown while loading, use `SkemaLoader.vue`.
 */
withDefaults(defineProps<{ size?: number }>(), { size: 26 })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 1024 1024"
    fill="none"
    stroke-linejoin="round"
    stroke-linecap="round"
    class="shrink-0"
    aria-hidden="true"
  >
    <rect width="1024" height="1024" rx="228" fill="#171a26" />
    <path d="M752 262H424L300 386v2l124 124h88" stroke="#ff6266" stroke-width="112" />
    <path d="M512 512h88l124 124v2L600 762H272" stroke="#5aa2ff" stroke-width="112" />
    <circle cx="512" cy="512" r="88" fill="#171a26" stroke="#fff" stroke-width="60" />
  </svg>
</template>
