import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Matches Vercel's production routing (vercel.json): client and API share one origin.
      '/api': 'http://localhost:3001',
    },
  },
})
