import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { include: ['fflate', 'manifold-3d'] },
  worker: { format: 'es' },
  build: { target: 'es2022' },
})
