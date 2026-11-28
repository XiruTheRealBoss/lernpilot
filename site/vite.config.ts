import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { lyceumRelay } from './server/lyceum.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), lyceumRelay()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Inline config stops Vite from picking up the repo root's postcss.config.js (Tailwind 3); this site uses Tailwind 4 via its Vite plugin.
  css: { postcss: { plugins: [] } },
  server: { port: 5173, strictPort: true },
  preview: { port: 4173 },
})
