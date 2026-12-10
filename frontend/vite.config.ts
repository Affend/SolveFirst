import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // VITE_API_URL is baked into the app at build time. Without it, src/api.ts falls back to
  // http://127.0.0.1:8000, so a hosted build (Cloudflare Pages, Render) would quietly call the
  // visitor's own computer. Stop the build instead. Locally, frontend/.env sets the value.
  if (command === 'build') {
    const env = loadEnv(mode, import.meta.dirname, 'VITE_')
    if (!env.VITE_API_URL) {
      throw new Error(
        'VITE_API_URL is not set. Set it to the backend address (for example in the Cloudflare ' +
          'Pages build variables), or in frontend/.env.local for a local build.',
      )
    }
  }

  return {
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
  }
})
