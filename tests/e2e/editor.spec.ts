import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

const btn = (page: Page, name: string | RegExp) =>
  page.getByRole('button', { name, exact: typeof name === 'string' })
const input = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })

async function projectMenu(page: Page, item: string) {
  await btn(page, /^Project menu/).click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/')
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
  for (const name of ['Content', 'Design', 'Print', 'Flat view', 'Export']) {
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
