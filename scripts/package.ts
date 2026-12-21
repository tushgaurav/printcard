import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { zipSync } from 'fflate'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
import { fontFiles } from '../src/card/type'

const release = 'release'
mkdirSync(release, { recursive: true })
const site: Record<string, Uint8Array> = {}
for (const file of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue
  const path = join(file.parentPath, file.name)
  site[relative('dist', path).split(sep).join('/')] = readFileSync(path)
}
writeFileSync(join(release, 'printcard-site.zip'), zipSync(site, { level: 9 }))

// Browsers restrict cross-file access from a local HTML document. Embed the
// artwork, fonts, CSS, worker, and WASM binary in a second, portable build.
const dataUrl = (path: string, mime: string) =>
  'data:' + mime + ';base64,' + readFileSync('public' + path).toString('base64')
const icon = dataUrl('/printcard.svg', 'image/svg+xml')
const assets: Record<string, string> = { '/printcard.svg': icon }
for (const name of Object.values(fontFiles)) {
  const path = '/type/' + name + '.woff'
  assets[path] = dataUrl(path, 'font/woff')
}
const bundle = await build({
  configFile: false,
  mode: 'portable',
  publicDir: false,
  plugins: [react()],
  define: { __PRINTCARD_ASSETS__: JSON.stringify(assets) },
  resolve: {
    alias: [{ find: /export\.worker\.ts\?worker$/, replacement: 'export.worker.ts?worker&inline' }],
  },
  // Local Chromium documents can start a classic blob worker without a
  // same-origin module fetch. Keep even the Node-only stub inside it.
  worker: { format: 'iife', rolldownOptions: { output: { codeSplitting: false } } },
  build: {
    target: 'es2022',
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    assetsInlineLimit: () => true,
    rolldownOptions: {
      input: resolve('src/main.tsx'),
      output: { codeSplitting: false },
    },
  },
})
if (Array.isArray(bundle) || !('output' in bundle)) throw new Error('Expected one portable build')
const code = bundle.output.find((f) => f.type === 'chunk' && f.isEntry)
const css = bundle.output.find((f) => f.fileName.endsWith('.css'))
if (code?.type !== 'chunk' || css?.type !== 'asset' || bundle.output.length !== 2) {
  throw new Error('Unexpected portable assets: ' + bundle.output.map((f) => f.fileName).join(', '))
}

const notices = [
  'dist/dependencies.md',
  'dist/print-engine-notices.txt',
  ...readdirSync('public/type')
    .filter((f) => f.endsWith('LICENSE.txt'))
    .map((f) => 'public/type/' + f),
]
  .map((path) => readFileSync(path, 'utf8'))
  .join('\n\n')
const escapeScript = (value: string) => value.replace(/<\/script/gi, '<\\/script')
const html = readFileSync('index.html', 'utf8')
  .replace(/\s*<link rel="preload"[^>]*>/g, '')
  .replace('href="/printcard.svg"', () => 'href="' + icon + '"')
  .replace('</head>', () => '<style>' + css.source + '</style></head>')
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    () =>
      '<script type="module">' +
      escapeScript(code.code) +
      '</script>\n' +
      '<script type="text/plain" id="licenses">' +
      escapeScript(notices) +
      '</script>',
  )
if (!html.includes(escapeScript(code.code))) throw new Error('Missing portable entry point')
writeFileSync(join(release, 'PrintCard.html'), html)
console.log('Created release/PrintCard.html and release/printcard-site.zip')
