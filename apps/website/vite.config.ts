import { fileURLToPath, URL } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'
import { fill } from './src/fill.ts'

// `npm run dev -w @skema/website` serves the page at http://127.0.0.1:4322/.
export default defineConfig({
  // Only the tests use these two: they take the page's data from the app. The page has no Vue.
  plugins: [vue(), fill()],
  resolve: { alias: { '@': fileURLToPath(new URL('../desktop/src', import.meta.url)) } },
  server: { host: '127.0.0.1', port: 4322, strictPort: true },
  preview: { host: '127.0.0.1', port: 4322, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      input: ['index.html', 'manual/index.html'].map((page) =>
        fileURLToPath(new URL(page, import.meta.url)),
      ),
    },
  },
  test: { name: 'website', environment: 'node' },
  assetsInclude: ['**/*.glb'],
})
