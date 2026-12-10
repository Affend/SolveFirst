import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // The router plugin must come before react(): it generates src/routeTree.gen.ts.
  plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwindcss()],
  // "@/..." imports point to src/ (the shadcn/ui components use them).
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    // Always port 5173: the backend only allows this address (CORS). If 5173 is busy,
    // Vite stops with a clear error instead of quietly moving to another port.
    port: 5173,
    strictPort: true,
  },
})
