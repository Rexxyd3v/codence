import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': {
      target: env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
      changeOrigin: true,
    },
  }

  return {
    plugins: [react(), tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('/node_modules/firebase/') || id.includes('/node_modules/@firebase/'))
              return 'firebase'
            if (id.includes('/node_modules/react-markdown/')) return 'markdown'
          },
        },
      },
    },
    server: { port: 5173, strictPort: true, proxy },
    preview: { proxy },
  }
})
