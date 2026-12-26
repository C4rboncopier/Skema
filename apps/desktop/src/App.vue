<script setup lang="ts">
import { useThemeStore } from '@/stores/theme'

// Creating the store puts the light or dark theme on the page.
useThemeStore()
</script>

<template>
  <RouterView />
</template>
