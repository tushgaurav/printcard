import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      name: 'print-engine-notices',
      apply: 'build',
      generateBundle() {
        // Vite's license report only includes the main bundle.
        this.emitFile({
          type: 'asset',
          fileName: 'print-engine-notices.txt',
          source: ['manifold-3d', 'fflate']
            .map(
              (name) => name + '\n\n' + readFileSync('node_modules/' + name + '/LICENSE', 'utf8'),
            )
            .join('\n\n'),
        })
      },
    },
  ],
  optimizeDeps: { include: ['fflate', 'manifold-3d'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    license: { fileName: 'dependencies.md' },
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
