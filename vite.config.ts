import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { include: ['fflate', 'manifold-3d'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    rolldownOptions: {
      output: {
        // Keep stable libraries cacheable independently from editor changes.
        codeSplitting: {
          groups: [
            { name: 'type-parser', test: /node_modules[\\/]opentype\.js[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
})
