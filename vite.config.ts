import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // relative asset paths so the same build works at a domain root or a
  // GitHub Pages project subpath (user.github.io/gallery-heist/)
  base: './',
  server: {
    port: 5173,
    host: true,
    proxy: { '/socket.io': { target: 'http://localhost:3001', ws: true } }
  },
  build: { outDir: 'dist', sourcemap: false }
})
