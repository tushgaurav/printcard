import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { zipSync } from 'fflate'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'
import { compose } from '../src/card/compose'
import { qrPayload } from '../src/card/qr'
import { testStrip } from '../src/card/testStrip'
import { loadFonts } from '../src/card/type'
import { decodeProject } from '../src/editor/projects'
import type { PrintFormat } from '../src/print/model'
import { checkPrintFile } from '../tests/checkPrintFile'

type Format = PrintFormat | 'strip' | 'png' | 'flat'
const examples: [string, string, Format[]][] = [
  ['contour', '01 Contour - raised', ['3mf', 'parts', 'stl', 'strip', 'png']],
  ['monogram', '02 Monogram - engraved', ['stl', 'png']],
  ['grove', '03 Grove - flush inlay', ['3mf', 'png']],
  ['signal', '04 Signal - manual color change', ['stl', '3mf', 'png']],
  ['contact', '05 Contact - vCard', ['3mf', 'flat', 'png']],
]

// Generate from the packaged editor. A broken offline worker or a missing
// font should fail the release, even if the print kernel works in Node.
await loadFonts(async (url) => Uint8Array.from(await readFile('public' + url)).buffer)
const files: Record<string, Uint8Array> = { 'README.txt': await readFile('examples/README.txt') }
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(12_000)
  const click = (name: string | RegExp) =>
    page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.goto(pathToFileURL(resolve('release/PrintCard.html')).href)

  for (const [id, folder, formats] of examples) {
    const name = id + '.printcard.json'
    const buffer = await readFile('examples/' + name)
    const card = decodeProject(buffer.toString())
    const { model, issues, fields } = compose(card)
    assert.deepEqual(issues, [])
    await page
      .locator('input[accept*="json"]')
      .setInputFiles({ name, buffer, mimeType: 'application/json' })
    await page.getByRole('button', { name: 'Project menu, ' + card.title, exact: true }).waitFor()
    const project = page.waitForEvent('download')
    await click(/^Project menu/)
    await page.getByRole('menuitem', { name: 'Save project file' }).click()
    const saved = await readFile(await (await project).path())
    assert.deepEqual(decodeProject(saved.toString()), card)
    files[folder + '/' + name] = saved

    for (const format of formats) {
      await click('Export')
      if (format === 'strip') await click('Test strip')
      if (format === 'png' || format === 'flat') await click('Image')
      if (format === 'flat') await click(/^Flat PNG/)
      if (format === 'parts') await click(/^Separate STLs/)
      if (format === 'stl' && card.mode === 'multi') await click(/^STL /)
      const extension =
        format === 'flat' ? 'png' : format === 'parts' ? 'zip' : format === 'strip' ? 'stl' : format
      const pending = page.waitForEvent('download')
      await click('Download ' + extension.toUpperCase())
      const file = await pending
      const data = await readFile(await file.path())
      if (format === 'flat' || format === 'png') {
        const image = PNG.sync.read(data)
        if (format === 'flat' && card.qr) {
          const pixels = new Uint8ClampedArray(image.data)
          assert.equal(jsQR(pixels, image.width, image.height)?.data, qrPayload(card))
        }
      } else if (format === 'strip') {
        const contacts = fields.find((field) => field.id === 'contacts')
        assert.ok(contacts)
        const strip = testStrip(model, contacts)
        checkPrintFile(strip, 'stl', data)
        await writeFile('release/printcard-test-strip.stl', data)
        console.log('Verified contact test strip', strip.width, '×', strip.height, 'mm')
      } else {
        checkPrintFile(model, format, data)
      }
      files[folder + '/' + file.suggestedFilename()] = data
    }
    console.log('Verified', folder)
  }
} finally {
  await browser.close()
}
await writeFile('release/printcard-samples.zip', zipSync(files, { level: 6 }))
console.log('Created release/printcard-samples.zip')
