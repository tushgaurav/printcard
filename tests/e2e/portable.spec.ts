import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fixture } from '../slicedFixture'
import { read3mf, analyzeMesh } from '../../src/print/inspect'

test('The portable editor traces a logo, measures filament and exports locally without a server', async ({
  page,
  context,
}) => {
  test.skip(
    !!process.env.PRINTCARD_URL,
    'Testing an existing deployment without building a local package',
  )
  const url = pathToFileURL(resolve('release/PrintCard.html')).href
  const external: string[] = []
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  context.on('request', (request) => {
    const target = request.url()
    if (target !== url && !/^(blob|data):/.test(target)) external.push(target.slice(0, 128))
  })
  await context.setOffline(true)
  await page.goto(url)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.getByRole('textbox', { name: 'Full name' }).fill('Manon Noël')
  await page.locator('.logo-section input[type=file]').setInputFiles({
    name: 'kite.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg"><path d="M5 0L10 5L5 10L0 5Z"/></svg>',
    ),
  })
  await click('Use logo')
  await click('Print')
  await click('Check sliced G-code')
  await page
    .getByRole('dialog')
    .locator('input[type=file]')
    .setInputFiles({
      name: 'card.gcode',
      mimeType: 'text/plain',
      buffer: Buffer.from(fixture({ before: 7 })),
    })
  await expect(page.getByText('Pause detected before layer 7')).toBeVisible()
  await click('Close dialog')
  await click('Estimate filament')
  const estimate = page.getByRole('table', { name: 'Estimated filament by slot' })
  await expect(estimate).toHaveAttribute('aria-busy', 'false')
  await expect(estimate.locator('tbody tr')).toHaveCount(3)
  await click('Done')
  await click('Export')
  const pending = page.waitForEvent('download')
  await click('Download 3MF')
  const file = await pending
  // macOS WebKit decomposes accented filenames on download.
  expect(file.suggestedFilename().normalize('NFC')).toBe('manon-noël.3mf')
  const card = read3mf(await readFile(await file.path()))
  expect(card.materials).toHaveLength(3)
  expect(card.build).toHaveLength(1)
  for (const { mesh } of card.objects) if (mesh) expect(analyzeMesh(mesh).badEdges).toBe(0)
  expect(external).toEqual([])
  expect(errors).toEqual([])
})
