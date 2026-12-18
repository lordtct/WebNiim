import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // relative paths, so the build works from any folder or sub-path of a web host
  base: './',
  // A fixed port keeps the origin stable, so Chrome remembers the USB permission between runs.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  // the barcode engine is ~1 MB but loads on its own, after the app is up
  build: { chunkSizeWarningLimit: 1000 },
})
