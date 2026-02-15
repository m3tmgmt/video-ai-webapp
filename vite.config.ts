import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Video AI Web App — MediaPipe + ROM + Voice AI
export default defineConfig({
  plugins: [react()],
  base: '/video-ai-webapp/',
  server: {
    port: 5174,
  },
  build: {
    outDir: 'dist',
  },
})
