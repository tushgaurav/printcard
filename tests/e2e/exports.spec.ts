import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'
import { fixture } from '../slicedFixture'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { analyzeMesh, read3mf, readStl } from '../../src/print/inspect'

const button = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const click = (page: Page, name: string | RegExp) => button(page, name).click()
async function download(page: Page, suffix: string) {
  const done = page.waitForEvent('download')
  await click(page, 'Download ' + suffix.toUpperCase())
  const file = await done
  expect(file.suggestedFilename()).toMatch(new RegExp('\\.' + suffix + '$'))
  await expect(page.getByRole('dialog')).toHaveCount(0)
  return readFile(await file.path())
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(button(page, 'Export')).toBeVisible()
})

test('3MF, grouped STL and merged STL downloads reflect real colors, depths and dimensions', async ({
  page,
}) => {
  await click(page, 'Export')
  await expect(page.getByRole('listitem')).toHaveCount(3)
  const tri = read3mf(await download(page, '3mf'))
  expect(tri.materials.map((m) => m.color)).toEqual(['#242527FF', '#FBF9F1FF', '#FF6024FF'])
  expect([...tri.extruders.values()]).toEqual([1, 2, 3])
  await click(page, 'Design')
  const link = page.getByRole('switch', { name: 'Link text and accent colors' })
  await link.click()
  await click(page, 'Export')
  await expect(page.getByRole('listitem')).toHaveCount(2)
  await expect(page.getByText('Text + Accent')).toBeVisible()
  const duo = read3mf(await download(page, '3mf'))
  expect([...duo.extruders.values()]).toEqual([1, 2, 2])
  await click(page, 'Print')
  await click(page, 'Flush inlay')
  await click(page, 'Export')
  await expect(button(page, /^STL /)).toHaveCount(0)
  await click(page, /^Separate STLs/)
  const zip = unzipSync(await download(page, 'zip'))
  const models = Object.entries(zip).filter(([name]) => name.endsWith('.stl'))
  expect(models).toHaveLength(2)
  for (const [, data] of models) {
    const report = analyzeMesh(readStl(data))
    expect(report.badEdges).toBe(0)
    expect(report.degenerate).toBe(0)
    expect(report.max[2]).toBeCloseTo(1.2, 4)
  }
  await click(page, 'Single color')
  const base = page.getByRole('spinbutton', { name: 'Base thickness value' })
  const relief = page.getByRole('spinbutton', { name: 'Artwork height value' })
  await base.fill('0.6')
  await base.press('Enter')
  await expect(relief).toHaveValue('0.2')
  await base.fill('1.8')
  await base.press('Enter')
  await expect(relief).toHaveValue('0.4')
  await click(page, 'Engraved')
  await click(page, 'Export')
  const mesh = analyzeMesh(readStl(await download(page, 'stl')))
  expect(mesh.badEdges).toBe(0)
  expect(mesh.min).toEqual([0, 0, 0])
  expect(mesh.max[2]).toBeCloseTo(1.8)
  expect(mesh.volume).toBeLessThan(85 * 55 * 1.8)
  await click(page, 'Multicolor')
  await click(page, 'Design')
  await link.click()
  await expect(button(page, /^Set accent color, #ff6024/i)).toBeVisible()
})

test('One-nozzle settings and STL export agree on the pause, including a different first layer', async ({
  page,
}) => {
  await click(page, 'Print')
  const panel = page.getByRole('complementary')
  const result = panel.locator('.pause-instructions')
  await expect(result).toContainText('Pause before layer 7')
  await expect(result).toContainText('After layer 6 at 1.2 mm')
  const height = page.getByRole('spinbutton', { name: 'Layer height', exact: true })
  await height.fill('0.16')
  await height.press('Enter')
  await expect(result).toContainText('Estimated pause before layer 8')
  await expect(panel.getByText(/base ends between layers/)).toBeVisible()
  await click(page, /^Fit to layers/)
  await expect(result).toContainText('Pause before layer 8')
  await expect(result).toContainText('After layer 7 at 1.16 mm')
  await expect(page.getByRole('spinbutton', { name: 'Base thickness value' })).toHaveValue('1.16')
  await click(page, 'Undo')
  await expect(result).toContainText('Estimated pause')
  await click(page, 'Export')
  await click(page, /^STL /)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Estimated pause before layer 8')).toBeVisible()
  await click(page, 'Edit layers')
  const first = dialog.getByRole('spinbutton', { name: 'First layer height' })
  await first.fill('0.24')
  await first.press('Enter')
  await expect(dialog.getByText('Pause before layer 8', { exact: true })).toBeVisible()
  await expect(dialog.getByText(/Z 1\.36 mm/)).toBeVisible()
  await click(page, 'Close dialog')
  await click(page, 'Single color')
  await expect(result).toContainText('Pause before layer 8')
  await click(page, 'Engraved')
  await expect(result).toHaveCount(0)
  await click(page, 'Multicolor')
  await click(page, 'Flush inlay')
  await expect(result).toHaveCount(0)
  await click(page, 'Raised')
  await page.reload()
  await click(page, 'Print')
  await expect(height).toHaveValue('0.16')
  await expect(panel.getByRole('spinbutton', { name: 'First layer height' })).toHaveValue('0.24')
  await expect(result).toContainText('Pause before layer 8')
})

test('Sliced G-code shows the actual pause, layer paths and file errors without changing the project', async ({
  page,
}) => {
  await click(page, 'Print')
  await click(page, 'Check sliced G-code')
  const dialog = page.getByRole('dialog', { name: 'Check sliced G-code' })
  const load = async (text: string) => {
    await dialog
      .locator('input[type=file]')
      .setInputFiles({ name: 'test.gcode', mimeType: 'text/plain', buffer: Buffer.from(text) })
  }
  await load('unreadable')
  await expect(dialog.getByRole('alert')).toContainText('plain .gcode')
  await load(fixture({ count: 4 }))
  await expect(dialog.getByText('Pause before layer 5')).toBeVisible()
  await expect(dialog.getByText(/Use layer 5 for this file/)).toBeVisible()
  await expect(dialog.getByText(/No pause detected/)).toBeVisible()
  await expect(dialog.getByText(/No matching lettering/)).toBeVisible()
  const canvas = dialog.locator('canvas')
  await expect(canvas).toBeVisible()
  expect(
    await canvas.evaluate((el: HTMLCanvasElement) => {
      const ctx = el.getContext('2d')!
      const pixel = (x: number, y: number) =>
        ctx.getImageData(Math.round((x / 85) * el.width), Math.round((y / 55) * el.height), 1, 1)
          .data[0]
      return pixel(6, 13) > 200 && pixel(9, 13) < 50
    }),
  ).toBe(true)
  const pane = dialog.getByRole('region', { name: 'Sliced layer preview' })
  await dialog.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => pane.evaluate((e) => e.scrollWidth / e.clientWidth)).toBeCloseTo(2, 1)
  await click(page, 'Next artwork layer')
  await expect(dialog.getByText(/Layer 6 of 6/)).toBeVisible()
  await expect(button(page, 'Next artwork layer')).toBeDisabled()
  await click(page, 'Previous artwork layer')
  await expect(dialog.getByText(/Layer 5 of 6/)).toBeVisible()
  await load(fixture({ before: 6 }))
  await expect(dialog.getByText(/Found a pause before layer 6/)).toBeVisible()
  await expect(dialog.getByRole('alert')).toContainText('move it to layer 7 (Z 1.4 mm)')
  await expect(dialog.getByText(/editor estimate differs/)).toHaveCount(0)
  await load(fixture({ before: 8 }))
  await expect(dialog.getByRole('alert')).toContainText('Found a pause before layer 8')
  await expect(dialog.getByRole('alert')).toContainText('move it to layer 7')
  await load(fixture({ before: 7 }).replace(';Z:1.6', ';Z:1.6\nM601'))
  await expect(dialog.getByRole('alert')).toContainText('keep only the pause at layer 7')
  await load(fixture({ before: 7 }))
  await expect(dialog.getByText('Pause detected before layer 7')).toBeVisible()
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Check sliced G-code')).toBeFocused()
  await expect(button(page, 'Undo')).toBeDisabled()
})

test('Test strips keep the exact outlines, depth and manual swap without editing the card', async ({
  page,
}) => {
  await click(page, 'Print')
  await click(page, 'Export test strip')
  const dialog = page.getByRole('dialog')
  await expect(button(page, 'Test strip')).toHaveAttribute('aria-pressed', 'true')
  await expect(dialog.getByText('Pause before layer 7')).toBeVisible()
  const selection = dialog.getByRole('combobox', { name: 'Text to test' })
  await expect(selection).toHaveValue('contacts')
  await expect(dialog.getByText('alex-morgan-contacts-test.stl')).toBeVisible()
  const contact = analyzeMesh(readStl(await download(page, 'stl')))
  expect(contact.badEdges).toBe(0)
  expect(contact.max.slice(0, 2)).toEqual([56, 21])
  expect(contact.max[2]).toBeCloseTo(1.6)
  await expect(button(page, 'Undo')).toBeDisabled()
  await click(page, 'Export')
  await click(page, 'Test strip')
  await selection.selectOption('role')
  const title = analyzeMesh(readStl(await download(page, 'stl')))
  expect(title.max[1]).toBeLessThan(contact.max[1])
  await click(page, 'Flush inlay')
  await click(page, 'Export test strip')
  await expect(dialog.locator('.pause-instructions')).toHaveCount(0)
  const inlay = read3mf(await download(page, '3mf'))
  expect(inlay.materials).toHaveLength(3)
  await click(page, 'Export')
  await expect(dialog.getByText('85 × 55 × 1.2 mm')).toBeVisible()
})

test('Batch estimates recalculate instantly per spool without editing the project', async ({
  page,
}) => {
  const estimate = async (count: number) => {
    await click(page, 'Print')
    await click(page, 'Estimate filament')
    const table = page.getByRole('table', { name: 'Estimated filament by slot' })
    await expect(table).toHaveAttribute('aria-busy', 'false')
    await expect(table.locator('tbody tr')).toHaveCount(count)
    return table
  }
  const table = await estimate(3)
  const totals = table.locator('tfoot')
  const length = totals.locator('td').first()
  const weight = totals.locator('td').last()
  const update = async (name: string, value: string) => {
    const field = page.getByRole('spinbutton', { name })
    await field.fill(value)
    await field.press('Enter')
  }
  await expect(weight).toHaveText('7.39 g')
  const cards = page.getByRole('spinbutton', { name: 'Cards' })
  await cards.fill('5.2')
  await cards.press('ArrowUp')
  await expect(cards).toHaveValue('6')
  await update('Cards', '50')
  await expect(totals).toContainText('50 cards')
  await expect(length).toHaveText('123.84 m')
  await update('Filament density', '1')
  await expect(weight).toHaveText('297.88 g')
  await update('Filament diameter', '3.5')
  await expect(length).toHaveText('30.96 m')
  await click(page, 'Done')
  await expect(button(page, 'Undo')).toBeDisabled()
  await click(page, 'Design')
  await page.getByRole('switch', { name: 'Link text and accent colors' }).click()
  await expect(await estimate(2)).toContainText('Text + Accent')
  await click(page, 'Done')
  await click(page, 'Single color')
  await expect(await estimate(1)).toContainText('Whole card')
})

test('Lettering protection follows the wall width and warns before printing fragile text', async ({
  page,
}) => {
  await click(page, 'Print')
  const control = page.getByRole('switch', { name: 'Strengthen text' })
  const width = page.getByRole('spinbutton', { name: 'Outer wall width' })
  const warning = /Thin strokes in the .* may break at/
  await expect(control).toBeChecked()
  await expect(width).toHaveValue('0.42')
  await control.click()
  await expect(page.getByText(warning)).toBeVisible()
  await click(page, 'Export')
  await expect(page.getByRole('dialog').getByText(warning)).toBeVisible()
  await click(page, 'Close dialog')
  await control.click()
  await expect(page.getByText(warning)).toHaveCount(0)
  await width.fill('0.47')
  await width.press('Enter')
  await page.reload()
  await click(page, 'Print')
  await expect(width).toHaveValue('0.47')
  await click(page, 'Check fine details')
  await expect(page.getByRole('spinbutton', { name: 'Line width' })).toHaveValue('0.47')
})

test('Exported artwork is a physical-size vector and PNG is a studio rendering', async ({
  page,
}) => {
  await click(page, 'Export')
  await click(page, 'Image')
  const png = PNG.sync.read(await download(page, 'png'))
  expect([png.width, png.height]).toEqual([2000, 1500])
  await click(page, 'Export')
  await click(page, 'Image')
  await click(page, /^SVG artwork/)
  const svg = (await download(page, 'svg')).toString()
  expect(svg).toContain('width="85mm" height="55mm"')
  expect(svg).toContain('<path')
  expect(svg).not.toMatch(/<text|<image|<script|NaN/)
})

test('Closing a pending PNG export discards its result and leaves the next dialog open', async ({
  page,
}) => {
  const downloads: string[] = []
  page.on('download', (file) => downloads.push(file.suggestedFilename()))
  await click(page, 'Export')
  await click(page, 'Image')
  // Hold the real canvas result so Escape reliably lands before its callback.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = encode
      encode.call(
        this,
        (blob) => {
          document.addEventListener('finish-png', () => callback(blob), { once: true })
          document.body.dataset.encoded = 'yes'
        },
        ...args,
      )
    }
  })
  await click(page, 'Download PNG')
  await expect(page.locator('body')).toHaveAttribute('data-encoded', 'yes')
  await page.keyboard.press('Escape')
  await click(page, 'Print guide')
  await page.evaluate(async () => {
    document.dispatchEvent(new Event('finish-png'))
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
  })
  await expect(page.getByRole('dialog', { name: 'Print guide' })).toBeVisible()
  expect(downloads).toEqual([])
})

test('A flat PNG preserves the outline, QR and single-color relief without editor controls', async ({
  page,
}) => {
  async function flatImage() {
    await click(page, 'Export')
    await click(page, 'Image')
    await click(page, /^Flat PNG/)
    await expect(page.getByText('alex-morgan-flat.png', { exact: true })).toBeVisible()
    const image = PNG.sync.read(await download(page, 'png'))
    expect([image.width, image.height]).toEqual([2000, 1294])
    expect(image.data[3]).toBe(0)
    expect(image.data.at(-1)).toBe(0)
    return image
  }
  await page.getByRole('switch', { name: 'Show QR code' }).click()
  const code = await flatImage()
  expect(jsQR(new Uint8ClampedArray(code.data), code.width, code.height)?.data).toBe(
    'https://morgan.design',
  )
  await page.getByRole('switch', { name: 'Show QR code' }).click()
  await click(page, 'Print')
  await click(page, 'Single color')
  await click(page, 'Engraved')
  const { data, width } = await flatImage()
  // Sample the name. Without lighting, a monochrome plate has no visible text.
  let highlights = 0
  for (let y = 410; y < 565; y++)
    for (let x = 150; x < 1060; x++) {
      if (data[(y * width + x) * 4] > 80) highlights++
    }
  expect(highlights).toBeGreaterThan(500)
})

test('QR codes decode from the actual flat preview and invalid destinations block print export', async ({
  page,
}) => {
  await click(page, 'Flat view')
  await page.getByRole('switch', { name: 'Show QR code' }).click()
  const area = page.getByRole('button', { name: 'Move QR code' })
  async function scan() {
    const png = PNG.sync.read(await area.screenshot({ animations: 'disabled' }))
    return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data
  }
  await expect.poll(scan).toBe('https://morgan.design')
  const right = (await area.boundingBox())!.x
  const website = page.getByRole('textbox', { name: 'Website', exact: true })
  await website.fill('alex@example.com')
  await expect(area).toHaveCount(0)
  await click(page, 'Export')
  await expect(
    page.getByRole('dialog').getByText(/Check the website in Contact details/),
  ).toBeVisible()
  await expect(button(page, 'Download 3MF')).toBeDisabled()
  await click(page, 'Close dialog')
  await website.fill('morgan.design')
  await click(page, 'Design')
  await page.getByRole('switch', { name: 'Swap sides' }).click()
  await expect.poll(async () => (await area.boundingBox())!.x).toBeLessThan(right - 100)
  await expect.poll(scan).toBe('https://morgan.design')
  await click(page, 'Content')
  const target = page.getByRole('combobox', { name: 'QR code destination' })
  await target.selectOption('vcard')
  await expect.poll(scan).toContain('EMAIL:alex@morgan.design')
  await target.selectOption('custom')
  await click(page, 'Export')
  await expect(button(page, 'Download 3MF')).toBeDisabled()
  await click(page, 'Close dialog')
  await page
    .getByRole('textbox', { name: 'QR code link or text' })
    .fill('https://example.com/hello')
  await expect.poll(scan).toBe('https://example.com/hello')
})

test('A locked palette carries from the rail to the gallery, saved project and 3MF', async ({
  page,
}) => {
  await click(page, 'Keep colors')
  await click(page, 'View all')
  const gallery = page.getByRole('dialog')
  await expect(gallery.getByRole('button', { name: 'Keep colors' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const signal = gallery.getByRole('button', { name: 'Signal', exact: true })
  await expect
    .poll(() =>
      signal
        .locator('canvas')
        .evaluate((el) =>
          Array.from((el as HTMLCanvasElement).getContext('2d')!.getImageData(20, 20, 1, 1).data),
        ),
    )
    .toEqual([36, 37, 39, 255])
  await signal.click()
  await page.reload()
  await expect(button(page, 'Keep colors')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, 'Signal')).toHaveAttribute('aria-pressed', 'true')
  await click(page, 'Export')
  const design = read3mf(await download(page, '3mf'))
  expect(design.materials.map((m) => m.color)).toEqual(['#242527FF', '#FBF9F1FF', '#FF6024FF'])
})

test('Logo import traces SVG, preserves a cutout and rejects an invalid file', async ({ page }) => {
  const upload = page.locator('.logo-section input[type="file"]')
  await upload.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) })
  await expect(page.getByRole('alert')).toContainText('empty')
  await expect(button(page, 'Use logo')).toBeDisabled()
  await click(page, 'Cancel')
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path fill-rule="evenodd" d="M10 10H190V190H10Z M60 60H140V140H60Z"/></svg>'
  await upload.setInputFiles({
    name: 'studio.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(svg),
  })
  await expect(button(page, 'Use logo')).toBeEnabled()
  const slider = page.getByRole('slider', { name: 'Threshold' })
  await expect(slider).toHaveValue('128')
  await slider.press('ArrowRight')
  await expect(slider).toHaveValue('129')
  await click(page, 'Reset to auto')
  await expect(slider).toHaveValue('128')
  await click(page, 'Use logo')
  await click(page, 'Signal')
  await expect(button(page, 'Choose logo, studio.svg')).toBeVisible()
  await page.reload()
  const stored = button(page, 'Choose logo, studio.svg')
  await expect(stored).toBeVisible()
  const path = await stored.locator('.mark-chip path').getAttribute('d')
  expect(path?.match(/M/g)).toHaveLength(2)
  await stored.click()
  await click(page, 'Remove uploaded logo')
  await expect(page.getByRole('switch', { name: 'Show logo' })).not.toBeChecked()
  await click(page, 'Undo')
  await expect(stored).toBeVisible()
})

test('Fine detail check highlights a configurable line width without changing the export or its format', async ({
  page,
}) => {
  await click(page, 'Export')
  await click(page, /^Separate STLs/)
  await click(page, 'Check fine details')
  const detail = page.getByRole('dialog', { name: 'Fine detail check' })
  const marks = detail.locator('.thin-sections')
  await expect(marks).toBeVisible()
  const narrow = await marks.locator('path').count()
  const width = detail.getByRole('spinbutton', { name: 'Line width' })
  await expect(width).toHaveValue('0.42')
  await width.fill('0.6')
  await width.press('Enter')
  await expect(detail.getByRole('status')).toContainText('0.6 mm')
  await expect.poll(() => marks.locator('path').count()).toBeGreaterThan(narrow)
  await click(page, 'Hide marks')
  await expect(marks).toHaveCount(0)
  await click(page, 'Show marks')
  await expect(marks).toBeVisible()
  const pane = detail.getByRole('region', { name: 'Top layer preview' })
  await click(page, 'Zoom in')
  await expect.poll(() => pane.evaluate((e) => e.scrollWidth / e.clientWidth)).toBeCloseTo(2, 1)
  await click(page, '200%, fit card')
  await expect.poll(() => pane.evaluate((e) => e.scrollWidth / e.clientWidth)).toBeCloseTo(1, 1)
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
  await expect(button(page, 'Check fine details')).toBeFocused()
  await expect(button(page, 'Download ZIP')).toBeEnabled()
  await click(page, 'Close dialog')
  await expect(button(page, 'Undo')).toBeDisabled()
})

test('System lettering becomes printable geometry where available and unavailable characters stay guarded', async ({
  page,
}) => {
  const name = page.getByRole('textbox', { name: 'Full name' })
  for (const text of ['山田 太郎', 'आदित्य शर्मा', 'مها الرحمن']) {
    await name.fill(text)
    await expect(name).toHaveValue(text)
    const available = await page.getByText(/Some lines use a font/).isVisible()
    if (!available) await expect(page.getByText(/unsupported characters/)).toBeVisible()
    await click(page, 'Export')
    if (available) {
      const doc = read3mf(await download(page, '3mf'))
      const mesh = doc.objects.find((o) => o.name === 'Text')?.mesh
      expect(mesh).toBeDefined()
      const report = analyzeMesh(mesh!)
      expect([report.badEdges, report.degenerate]).toEqual([0, 0])
    } else {
      await expect(button(page, 'Download 3MF')).toBeDisabled()
      await click(page, 'Close dialog')
    }
  }
  await name.fill('Alex 😄')
  await expect(page.getByText(/unsupported characters/)).toBeVisible()
  await click(page, 'Export')
  await expect(button(page, 'Download 3MF')).toBeDisabled()
})
