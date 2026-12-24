import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // The chemistry engine is shared with the API, which replays and grades the same calculations.
      '@chemistry': path.resolve(__dirname, '../backend/chemistry'),
      // Science-lab simulation definitions (pure data), shared with the student and owner APIs.
      '@science': path.resolve(__dirname, '../backend/science'),
    },
  },
  build: {
    chunkSizeWarningLimit: 1000,
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
    // Nothing else of the backend is served to the browser.
    fs: { allow: [__dirname, path.resolve(__dirname, '../backend/chemistry'), path.resolve(__dirname, '../backend/science')] },
  },
})
