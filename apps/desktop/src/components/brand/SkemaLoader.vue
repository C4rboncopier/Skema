<script setup lang="ts">
/**
 * The animated Skema logo used instead of spinners. The shape is the app icon
 * (`src-tauri/icons/app-icon.svg`) without its tile: both lines draw in towards the station, then
 * a short pulse travels along them until the work is done. Pure SVG + CSS; "reduce motion" gets a
 * slow fade instead.
 */
withDefaults(defineProps<{ size?: number; label?: string }>(), { size: 32, label: 'Loading' })
</script>

<template>
  <svg
    class="skema-loader"
    :width="size"
    :height="size"
    viewBox="192 192 640 640"
    role="img"
    :aria-label="label"
  >
    <path class="sl-line sl-power" pathLength="1" d="M752 262H424L300 386v2l124 124h88" />
    <path class="sl-line sl-network" pathLength="1" d="M272 762H600L724 638v-2L600 512h-88" />
    <path
      class="sl-pulse"
      pathLength="1"
      d="M752 262H424L300 386v2l124 124h176l124 124v2L600 762H272"
    />
    <circle class="sl-station" cx="512" cy="512" r="88" />
  </svg>
</template>

<style scoped>
.skema-loader {
  display: inline-block;
  flex-shrink: 0;
  overflow: visible;
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.sl-line {
  stroke-width: 112;
  stroke-dasharray: 1;
  animation: sl-draw 0.6s cubic-bezier(0.4, 0, 0.2, 1) both;
}
.sl-power {
  stroke: var(--signal-power);
}
.sl-network {
  stroke: var(--signal-network);
}
.sl-pulse {
  stroke: #fff;
  stroke-width: 44;
  stroke-dasharray: 0.08 0.92;
  opacity: 0;
  animation: sl-run 1.3s linear 0.7s infinite;
}
.sl-station {
  fill: var(--skema-bg-panel);
  stroke: currentColor;
  stroke-width: 60;
}
@keyframes sl-draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes sl-run {
  from {
    opacity: 1;
    stroke-dashoffset: 0.08;
  }
  to {
    opacity: 1;
    stroke-dashoffset: -0.92;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sl-line,
  .sl-pulse {
    animation: none;
  }
  .skema-loader {
    animation: sl-fade 2.4s ease-in-out infinite;
  }
  @keyframes sl-fade {
    0%,
    100% {
      opacity: 0.35;
    }
    50% {
      opacity: 1;
    }
  }
}
</style>
