import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // A fixed port keeps the origin stable, so Chrome remembers the USB permission between runs.
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
})
