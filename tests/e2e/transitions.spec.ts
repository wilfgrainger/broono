import { expect, test, type Page } from '@playwright/test'

// Micro-interactions: the tab pill, hold to erase, the Save button and its guards.

async function setUp(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start using Broono' }).click()
  await expect(page.getByText('Welcome to')).toBeVisible()
  for (let step = 0; step < 5; step += 1) {
    if (step === 2) {
      const start = page.getByRole('group', { name: 'Starting Weight' })
      await start.getByRole('spinbutton', { name: 'Stones' }).fill('14')
      await start.getByRole('spinbutton', { name: 'Pounds' }).fill('4')
    }
    await page.getByRole('button', { name: /Continue/ }).click()
  }
  await page.getByRole('button', { name: /Get Started/ }).click()
  await expect(page.getByText('Current Weight')).toBeVisible()
}

const storeOf = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('broono-store') ?? 'null')?.state)

const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openEraseDialog(page: Page) {
  await page.getByRole('button', { name: 'Open settings' }).click()
  await page.getByRole('button', { name: 'Erase data from this device' }).click()
  const dialog = page.getByRole('dialog', { name: 'Erase all Broono data?' })
  const confirm = dialog.getByRole('button', { name: /^Erase everything/ })
  await expect(confirm).toBeVisible()
  await expect(confirm).toHaveAccessibleDescription(/Hold to erase/)
  return { dialog, confirm }
}

async function expectErased(page: Page) {
  await expect(page.getByText('Local-only on your phone')).toBeVisible()
  // The landing page shows just before the app reloads, so a read can meet the navigation.
  await expect(async () => expect((await storeOf(page))?.hasStarted).toBe(false)).toPass()
}

/** Longer than the hold, to show that nothing fires late. */
const PAST_HOLD_MS = 1700

test('releasing the erase button early, or sliding off it, keeps the data', async ({ page }) => {
  await setUp(page)
  const { dialog, confirm } = await openEraseDialog(page)

  await confirm.hover()
  await page.mouse.down()
  await page.waitForTimeout(500)
  await page.mouse.up()
  await expect(dialog.getByRole('status')).toContainText('Released too soon')
  await page.waitForTimeout(PAST_HOLD_MS)

  await confirm.hover()
  await page.mouse.down()
  await page.waitForTimeout(300)
  await page.mouse.move(2, 2)
  await page.waitForTimeout(PAST_HOLD_MS)
  await page.mouse.up()

  // Keyboard released early.
  await confirm.focus()
  await page.keyboard.down('Space')
  await page.waitForTimeout(400)
  await page.keyboard.up('Space')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(PAST_HOLD_MS)

  // Esc in mid-hold.
  await confirm.hover()
  await page.mouse.down()
  await page.waitForTimeout(300)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Erase data from this device' })).toBeFocused()
  await page.waitForTimeout(PAST_HOLD_MS)
  await page.mouse.up()

  expect((await storeOf(page)).hasStarted).toBe(true)
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
})

test('holding the erase button until it fills erases', async ({ page }) => {
  await setUp(page)
  const { confirm } = await openEraseDialog(page)
  await confirm.hover()
  await page.mouse.down()
  await expectErased(page)
})

for (const key of ['Space', 'Enter']) {
  test(`holding ${key} on the erase button erases`, async ({ page }) => {
    await setUp(page)
    const { confirm } = await openEraseDialog(page)
    await confirm.focus()
    await page.keyboard.down(key)
    await page.waitForTimeout(400)
    expect((await storeOf(page)).hasStarted).toBe(true)
    await expectErased(page)
  })
}

test('a click with no press behind it (assistive technology) erases at once', async ({ page }) => {
  await setUp(page)
  const { confirm } = await openEraseDialog(page)
  // Hovering and leaving is not a press, and must not swallow the click that follows.
  await confirm.hover()
  await page.mouse.move(2, 2)
  await confirm.evaluate((button: HTMLElement) => button.click())
  await expectErased(page)
})

test('the other confirmations still take a single click', async ({ page }) => {
  await setUp(page)
  await tab(page, 'Journal').click()
  await page.getByPlaceholder(/Noticed your clothes/).fill('One entry')
  await page.getByRole('button', { name: 'Save journal entry' }).click()
  await page.getByRole('button', { name: /Delete entry/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete this entry?' })
  await expect(dialog.getByText('Hold to erase')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Delete entry' }).click()
  await expect(page.getByText('One entry')).toHaveCount(0)
})

async function expectPillUnder(page: Page, name: string) {
  await expect(async () => {
    const pill = (await page.locator('.nav-pill').boundingBox())!
    const button = (await tab(page, name).boundingBox())!
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      expect(Math.abs(pill[side] - button[side]), `${name} ${side}`).toBeLessThanOrEqual(3)
    }
  }).toPass({ timeout: 5_000 })
  await expect(page.locator('.nav-pill')).toHaveCSS('opacity', '1')
  await expect(tab(page, name)).toHaveAttribute('aria-current', 'page')
}

test('the tab pill follows taps, Back, rotation and settings', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setUp(page)
  await expectPillUnder(page, 'Home')
  for (const name of ['Log', 'Progress', 'Guide', 'Journal', 'Home', 'Journal']) {
    await tab(page, name).click()
    await expectPillUnder(page, name)
  }
  await page.goBack()
  await expectPillUnder(page, 'Home')
  await page.goBack()
  await expectPillUnder(page, 'Journal')

  for (const size of [{ width: 844, height: 390 }, { width: 820, height: 1180 }, { width: 360, height: 740 }]) {
    await page.setViewportSize(size)
    await expectPillUnder(page, 'Journal')
  }

  await page.getByRole('button', { name: 'Open settings' }).click()
  await expect(page.locator('.nav-pill')).toHaveCSS('opacity', '0')
  await tab(page, 'Progress').click()
  await expectPillUnder(page, 'Progress')
})

async function fillWeighIn(page: Page) {
  await tab(page, 'Log').click()
  await page.getByRole('radio', { name: 'No injection this time' }).check()
  await page.getByRole('spinbutton', { name: 'Stones' }).fill('13')
  await page.getByRole('spinbutton', { name: 'Pounds' }).fill('10')
}

test('a rapid double click or double submit saves one log', async ({ page }) => {
  await setUp(page)
  await fillWeighIn(page)
  await page.getByRole('button', { name: /Save Log/ }).dblclick()
  await expect(page.getByRole('status')).toContainText('Log Saved')
  expect((await storeOf(page)).logs).toHaveLength(1)

  await expect(page.getByText('Current Weight')).toBeVisible()
  await fillWeighIn(page)
  // Two submits in one task, as a key repeat could send, before any re-render.
  await page.locator('form').evaluate((form: HTMLFormElement) => {
    form.requestSubmit()
    form.requestSubmit()
  })
  await expect(page.locator('#save-log-btn')).toHaveAttribute('data-phase', /saving|done/)
  await expect(page.getByRole('status')).toContainText('Log Saved')
  expect((await storeOf(page)).logs).toHaveLength(2)
})

test('a log that cannot be written gets the storage warning, not a check mark', async ({ page }) => {
  await setUp(page)
  await fillWeighIn(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }
  })
  await page.getByRole('button', { name: /Save Log/ }).click()
  await expect(page.getByRole('alert')).toContainText('Changes could not be saved on this device')
  await expect(page.locator('#save-log-btn[data-phase]')).toHaveCount(0)
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })

  test('saving skips the button animation and hold to erase still works', async ({ page }) => {
    await setUp(page)
    expect(await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
    await fillWeighIn(page)
    // Read in the same frame as the submit: the saved screen is already there.
    await page.getByRole('button', { name: /Save Log/ }).click()
    await expect(page.locator('#save-log-btn')).toHaveCount(0, { timeout: 250 })
    await expect(page.getByRole('status')).toContainText('Log Saved')
    expect((await storeOf(page)).logs).toHaveLength(1)
    await expect(page.getByText('Current Weight')).toBeVisible()

    const { confirm } = await openEraseDialog(page)
    await confirm.hover()
    await page.mouse.down()
    await page.waitForTimeout(400)
    expect((await storeOf(page)).hasStarted).toBe(true)
    await expectErased(page)
  })
})
