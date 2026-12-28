import { test, expect, type Page, type Locator } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function center(target: Locator) {
  const box = await target.boundingBox()
  if (!box) throw new Error('Missing placement handle')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function drag(page: Page, target: Locator, x: number, y: number) {
  const start = await center(target)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(button(page, 'Flat view')).toBeVisible()
})

test('Dragging, correcting overlaps, undo and precise placement share the same positions', async ({
  page,
}) => {
  await button(page, 'Flat view').click()
  const name = button(page, 'Move full name')
  const contact = await center(button(page, 'Move contact details'))
  const start = await center(name)
  await drag(page, name, contact.x, contact.y)
  await expect(page.getByText(/may overlap/)).toBeVisible()
  await expect(name).toBeFocused()
  await drag(page, name, start.x + 28, start.y)
  expect((await center(name)).x).toBeCloseTo(start.x + 28, 0)
  await expect(page.getByText(/may overlap/)).toHaveCount(0)
  await button(page, 'Undo').click()
  await expect(page.getByText(/may overlap/)).toBeVisible()
  await button(page, 'Undo').click()
  await expect(button(page, 'Reset layout')).toHaveCount(0)
  await name.focus()
  await page.keyboard.press('ArrowRight')
  const afterArrow = await center(name)
  expect(afterArrow.x - start.x).toBeGreaterThan(5)
  await page.keyboard.press('Enter')
  expect((await center(name)).x).toEqual(afterArrow.x)
  await page.keyboard.press('Alt+ArrowRight')
  expect(((await center(name)).x - afterArrow.x) / (afterArrow.x - start.x)).toBeCloseTo(0.1, 1)
  await page.keyboard.press('Home')
  await expect(button(page, 'Reset layout')).toHaveCount(0)
})

test('Flat view snaps to the card center, allows unrestricted Alt-drag, and hides guides on release', async ({
  page,
}) => {
  await button(page, 'Flat view').click()
  const logo = button(page, 'Move logo')
  const from = await center(logo)
  const card = await center(page.locator('.canvas-area'))
  const guides = page.locator('.alignment-guide')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(card.x + 2, card.y - 2, { steps: 4 })
  await expect(guides).toHaveCount(2)
  const snapped = await center(logo)
  expect(snapped.x).toBeCloseTo(card.x, 0)
  expect(snapped.y).toBeCloseTo(card.y, 0)
  await page.mouse.up()
  await expect(guides).toHaveCount(0)
  await button(page, 'Undo').click()
  expect(await center(logo)).toEqual(from)
  await page.keyboard.down('Alt')
  await drag(page, logo, card.x + 3, card.y - 3)
  await page.keyboard.up('Alt')
  const free = await center(logo)
  expect(free.x - snapped.x).toBeGreaterThan(1.5)
  expect(snapped.y - free.y).toBeGreaterThan(1.5)
  await page.reload()
  await button(page, 'Flat view').click()
  expect(await center(logo)).toEqual(free)
})

test('Flat view flags a logo over the pattern and clears the warning when the pattern is hidden', async ({
  page,
}) => {
  await button(page, 'Flat view').click()
  const logo = button(page, 'Move logo')
  const start = await center(logo)
  await drag(page, logo, start.x + 560, start.y + 40)
  await expect(logo).toHaveAttribute('data-conflict', 'pattern')
  await expect(page.getByText(/overlap the pattern/)).toBeVisible()
  const custom = await center(logo)
  await button(page, 'Design').click()
  await page.getByRole('switch', { name: 'Template pattern' }).click()
  await expect(logo).not.toHaveAttribute('data-conflict', 'pattern')
  expect(await center(logo)).toEqual(custom)
  await button(page, 'Reset layout').click()
  expect(await center(logo)).toEqual(start)
})

test('Camera rotation, zoom and full screen never alter the card', async ({ page }) => {
  const stage = page.locator('.canvas-area')
  const image = page.getByRole('img', { name: 'Preview for Alex Morgan' })
  // Compare the opaque projected area. Anti-aliasing and the PNG encoder
  // can vary when the browser moves a canvas between GPU and CPU backends.
  const coverage = () =>
    image.evaluate((el) => {
      const canvas = el as HTMLCanvasElement
      const { width, height } = canvas
      const data = canvas.getContext('2d')!.getImageData(0, 0, width, height).data
      let opaque = 0
      for (let i = 3; i < data.length; i += 4) if (data[i] > 240) opaque++
      return opaque / (width * height)
    })
  await expect.poll(coverage).toBeGreaterThan(0.2)
  const original = await coverage()
  await drag(page, stage, 640, 415)
  await expect.poll(coverage).toBeLessThan(original * 0.5)
  await button(page, 'Zoom in').click()
  await expect(page.getByText('110%')).toBeVisible()
  await button(page, 'Full screen').click()
  await expect(button(page, 'Content')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Content')).toBeVisible()
  await button(page, 'Reset view').click()
  await expect(page.getByText('100%')).toBeVisible()
  await expect.poll(coverage).toBeCloseTo(original, 2)
  await expect(button(page, 'Undo')).toBeDisabled()
})

test.describe('Touch layout', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  test('Mobile controls, templates and dialogs stay within the viewport', async ({ page }) => {
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(size)
      for (const tab of ['Content', 'Design', 'Print']) {
        await button(page, tab).tap()
        const overflow = await page
          .locator('.inspector-scroll')
          .evaluate((el) => el.scrollWidth - el.clientWidth)
        expect(overflow).toBeLessThanOrEqual(1)
      }
      await button(page, 'Templates').tap()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeInViewport({ ratio: 0.99 })
      await dialog.getByRole('button', { name: 'Bloom', exact: true }).tap()
      await expect(dialog).toHaveCount(0)
      await button(page, 'Export').tap()
      await expect(button(page, 'Download 3MF')).toBeInViewport({ ratio: 0.99 })
      await button(page, 'Close dialog').tap()
    }
  })
  test('Pinching on a flat layout zooms around the gesture without moving any groups', async ({
    browserName,
    page,
  }) => {
    test.skip(browserName !== 'chromium', 'Multi-touch dispatch uses Chromium input events')
    await button(page, 'Flat view').tap()
    const cdp = await page.context().newCDPSession(page)
    const fingers = (dx: number) => [
      { id: 1, x: 190 - dx, y: 205 },
      { id: 2, x: 190 + dx, y: 205 },
    ]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(42) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(84) })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.getByText('200%')).toBeVisible()
    await expect(button(page, 'Undo')).toBeDisabled()
    await button(page, 'Reset view').tap()
    const mark = button(page, 'Move logo')
    const logo = await center(mark)
    const role = await center(button(page, 'Move job title'))
    async function moveLogo(x: number) {
      const start = await center(mark)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...start, id: 3 }],
      })
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...start, x, id: 3 }],
      })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await moveLogo(logo.x + 32)
    await expect(button(page, 'Undo')).toBeEnabled()
    expect((await center(mark)).x).toBeCloseTo(logo.x + 32, 0)
    await moveLogo(role.x - 2)
    expect((await center(mark)).x).toBeCloseTo(role.x, 0)
    await page.getByRole('button', { name: /^Reset( layout)?$/ }).tap()
    expect((await center(button(page, 'Move logo'))).x).toEqual(logo.x)
  })
})
