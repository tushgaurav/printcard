import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { defaultCard } from '../../src/card/templates'

const btn = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const input = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })

async function projectMenu(page: Page, item: string) {
  await btn(page, /^Project menu/).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('./')
  await expect(btn(page, 'Export')).toBeVisible()
})

test('Rename and New card give keyboard focus to the selected title and save on Enter', async ({
  page,
}) => {
  for (const [action, title] of [
    ['Rename', 'Studio'],
    ['New card', 'Second card'],
  ]) {
    await projectMenu(page, action)
    await expect(input(page, 'Project name')).toBeFocused()
    await page.keyboard.type(title)
    await page.keyboard.press('Enter')
    await expect(btn(page, 'Project menu, ' + title)).toBeVisible()
  }
  await page.reload()
  await expect(btn(page, 'Project menu, Second card')).toBeVisible()
  await projectMenu(page, 'My cards')
  await btn(page, /^Studio/).click()
  await expect(btn(page, 'Project menu, Studio')).toBeVisible()
})

test('Adding, reordering and removing fields keeps keyboard focus in the editor', async ({
  page,
}) => {
  for (const field of ['Company', 'Social handle', 'Location']) {
    await btn(page, 'Add field').click()
    await page.getByRole('menuitem', { name: field, exact: true }).click()
    await expect(input(page, field)).toBeFocused()
    await page.keyboard.insertText(field + ' test')
    await expect(input(page, field)).toHaveValue(field + ' test')
  }
  await btn(page, 'Location options').click()
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect(input(page, 'Location')).toBeFocused()
  await btn(page, 'Location options').click()
  await page.getByRole('menuitem', { name: 'Remove field' }).click()
  await expect(input(page, 'Social handle')).toBeFocused()
  await expect(input(page, 'Location')).toHaveCount(0)
  await btn(page, 'Add field').click()
  await page.getByRole('menuitem', { name: 'Custom text' }).click()
  await expect(input(page, 'Custom text')).toBeFocused()
})

test('One undo reverses a typing burst and also works inside the palette', async ({ page }) => {
  await input(page, 'Full name').fill('Taylor Park')
  await input(page, 'Full name').pressSequentially('hurst')
  await page.keyboard.press('Control+z')
  await expect(input(page, 'Full name')).toHaveValue('Alex Morgan')
  await btn(page, 'Redo').click()
  await expect(input(page, 'Full name')).toHaveValue('Taylor Parkhurst')
  await btn(page, 'Design').click()
  await btn(page, /^Set card base color/).click()
  await btn(page, '#df2935').click()
  await expect(input(page, 'Card base hex')).toHaveValue('#DF2935')
  await page.keyboard.press('Control+z')
  await expect(input(page, 'Card base hex')).toHaveValue('#242527')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(input(page, 'Full name')).toHaveValue('Taylor Parkhurst')
})

test('Core editor sections and export dialog pass the automated accessibility audit', async ({
  page,
}) => {
  for (const name of [
    'Content',
    'Design',
    'Print',
    'Estimate filament',
    'Flat view',
    'Export',
    'Check fine details',
  ]) {
    await btn(page, name).click()
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    )
    const results = await new AxeBuilder({ page }).analyze()
    expect(
      results.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      name,
    ).toEqual([])
    if (name === 'Estimate filament') await btn(page, 'Done').click()
  }
})

test('Template rail takes one Tab and gallery selections retain content', async ({ page }) => {
  await input(page, 'Full name').fill('Zoe Chen')
  const rail = page.getByRole('region', { name: 'Card templates' })
  await expect(rail.locator('.template-item[tabindex="0"]')).toHaveCount(1)
  await btn(page, 'Contour').focus()
  await page.keyboard.press('ArrowRight')
  await expect(btn(page, 'Editorial')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(btn(page, 'Editorial')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('End')
  await expect(rail.locator('.template-item').last()).toBeFocused()
  await btn(page, 'View all').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Minimal', exact: true }).click()
  await dialog.getByRole('searchbox').fill('Contour')
  await expect(dialog.getByText('No matching templates')).toBeVisible()
  await btn(page, 'Show all templates').click()
  await dialog.getByRole('searchbox').fill('Signal')
  await dialog.getByRole('button', { name: 'Signal', exact: true }).click()
  await expect(btn(page, 'Signal')).toHaveAttribute('aria-pressed', 'true')
  await expect(input(page, 'Full name')).toHaveValue('Zoe Chen')
  await btn(page, 'Undo').click()
  await expect(btn(page, 'Editorial')).toHaveAttribute('aria-pressed', 'true')
})

test('Reopening the same project file reuses it and invalid files leave the editor intact', async ({
  page,
}) => {
  await input(page, 'Full name').fill('Jamie Ortiz')
  const pending = page.waitForEvent('download')
  await projectMenu(page, 'Save project file')
  const file = await pending
  expect(file.suggestedFilename()).toBe('jamie-ortiz.printcard.json')
  const upload = page.locator('input[accept*="json"]')
  await projectMenu(page, 'Duplicate card')
  await input(page, 'Full name').fill('A different card')
  await upload.setInputFiles(await file.path())
  await expect(input(page, 'Full name')).toHaveValue('Jamie Ortiz')
  await upload.setInputFiles(await file.path())
  await expect(page.getByRole('status')).toContainText('existing card')
  await projectMenu(page, 'My cards')
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.open-project')).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Delete Untitled card copy', exact: true }).click()
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(dialog.locator('.open-project')).toHaveCount(1)
  await btn(page, 'Close dialog').click()
  await upload.setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"not":"a card"}'),
  })
  await expect(page.getByRole('status')).toContainText('not a supported PrintCard project')
  await expect(input(page, 'Full name')).toHaveValue('Jamie Ortiz')
})

test('An older Cardform backup reopens and saves as an editable PrintCard file', async ({
  page,
}) => {
  const card = {
    ...defaultCard,
    title: 'Work',
    name: 'María León',
    swapSides: true,
    linkColors: undefined,
    nameLines: undefined,
  }
  await page.locator('input[accept*="json"]').setInputFiles({
    name: 'work.cardform.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ format: 'cardform', version: 1, card })),
  })
  await expect(input(page, 'Full name')).toHaveValue(card.name)
  await page.reload()
  await input(page, 'Job title').fill('Architect')
  const pending = page.waitForEvent('download')
  await projectMenu(page, 'Save project file')
  const file = await pending
  expect(file.suggestedFilename()).toBe('work.printcard.json')
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toMatchObject({
    format: 'printcard',
    version: 1,
    card: {
      name: card.name,
      role: 'Architect',
      swapSides: true,
      linkColors: false,
      nameLines: 'auto',
    },
  })
})

test('Repeated imports reuse a numbered copy and preserve subsequent edits', async ({ page }) => {
  const upload = page.locator('input[accept*="json"]')
  const backup = {
    name: 'studio.printcard.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'printcard',
        version: 1,
        card: { ...defaultCard, name: 'Evan West' },
      }),
    ),
  }
  await upload.setInputFiles(backup)
  await expect(btn(page, 'Project menu, Untitled card 2')).toBeVisible()
  await page.reload()
  await upload.setInputFiles(backup)
  await expect(page.getByRole('status')).toContainText('existing card')
  await expect(btn(page, 'Project menu, Untitled card 2')).toBeVisible()
  await input(page, 'Full name').fill('Kept my edits')
  await upload.setInputFiles(backup)
  await expect(btn(page, 'Project menu, Untitled card 3')).toBeVisible()
  await projectMenu(page, 'My cards')
  await expect(page.getByRole('dialog').locator('.open-project')).toHaveCount(3)
  await btn(page, /^Untitled card 2 Kept my edits/).click()
  await expect(input(page, 'Full name')).toHaveValue('Kept my edits')
})

test('Two tabs editing the same card keep both sets of changes', async ({ page, context }) => {
  const second = await context.newPage()
  await second.goto('./')
  await expect(input(second, 'Full name')).toHaveValue('Alex Morgan')
  await input(page, 'Full name').fill('In the first tab')
  await input(second, 'Full name').fill('In the second tab')
  await expect(second.getByRole('status')).toContainText('Another tab')
  await projectMenu(second, 'My cards')
  await expect(second.getByText('In the first tab')).toBeVisible()
  await expect(second.getByText('In the second tab')).toBeVisible()
  await second.close()
})

test('Storage failures leave projects accessible in the tab and downloadable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('Storage blocked')
      },
    })
  })
  await page.reload()
  const warning = btn(page, /^Unsaved changes/)
  await expect(warning).toBeVisible()
  await input(page, 'Full name').fill('Offline studio')
  await projectMenu(page, 'New card')
  await expect(input(page, 'Project name')).toHaveValue('Untitled card 2')
  await page.keyboard.press('Enter')
  await projectMenu(page, 'My cards')
  await expect(page.getByText('This tab only', { exact: true })).toHaveCount(2)
  await btn(page, /^Untitled card Offline studio/).click()
  await expect(input(page, 'Full name')).toHaveValue('Offline studio')
  const pending = page.waitForEvent('download')
  await warning.click()
  expect((await pending).suggestedFilename()).toBe('offline-studio.printcard.json')
})
