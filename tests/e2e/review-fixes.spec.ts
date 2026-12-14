import { expect, test, type Page } from '@playwright/test'

// The suite runs with an en-GB locale, so new profiles default to stones and pounds.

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

async function saveLog(page: Page, stones: string, pounds: string) {
  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await page.getByRole('radio', { name: 'No injection this time' }).check()
  await page.getByRole('spinbutton', { name: 'Stones' }).fill(stones)
  await page.getByRole('spinbutton', { name: 'Pounds' }).fill(pounds)
  await page.getByRole('button', { name: /Save Log/ }).click()
  await expect(page.getByRole('status')).toContainText('Log Saved')
  await expect(page.getByText('Current Weight')).toBeVisible()
}

const profileOf = (page: Page) =>
  page.evaluate(() => JSON.parse(window.localStorage.getItem('broono-store') ?? 'null')?.state?.profile)

const openSettings = (page: Page) => page.getByRole('button', { name: 'Open settings' }).click()

test('invalid goal weight typing does not erase the goal; only an empty field clears it', async ({ page }) => {
  await setUp(page)
  await openSettings(page)

  const goal = page.getByRole('group', { name: /Goal weight/ })
  await goal.getByRole('spinbutton', { name: 'Stones' }).fill('12')
  await goal.getByRole('spinbutton', { name: 'Pounds' }).fill('0')
  await expect.poll(async () => (await profileOf(page)).goalWeight).toBe(168)

  // Far above any real weight: ignored, the saved goal stays.
  await goal.getByRole('spinbutton', { name: 'Stones' }).fill('500')
  expect((await profileOf(page)).goalWeight).toBe(168)

  await goal.getByRole('spinbutton', { name: 'Stones' }).fill('')
  await expect.poll(async () => (await profileOf(page)).goalWeight).toBe(0)
})

test('a typed future treatment start date is rejected', async ({ page }) => {
  await setUp(page)
  await openSettings(page)

  const input = page.getByLabel('Treatment start date')
  await input.fill('2020-01-15')
  await expect.poll(async () => (await profileOf(page)).treatmentStartDate).toBe('2020-01-15')

  await input.fill('2099-01-01')
  expect((await profileOf(page)).treatmentStartDate).toBe('2020-01-15')
})

test('delete labels tell same-day logs apart and focus moves to the heading after deleting', async ({ page }) => {
  await setUp(page)
  await saveLog(page, '13', '10')
  await saveLog(page, '13', '8')
  await page.getByRole('button', { name: 'Progress', exact: true }).click()

  const first = page.getByRole('button', { name: /^Delete log from .*13 st 10 lbs/ })
  const second = page.getByRole('button', { name: /^Delete log from .*13 st 8 lbs/ })
  await expect(first).toHaveCount(1)
  await expect(second).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^Edit log from .*13 st 8 lbs/ })).toHaveCount(1)

  await second.click()
  await page.getByRole('dialog', { name: 'Delete this log?' }).getByRole('button', { name: 'Delete log' }).click()
  await expect(page.getByRole('button', { name: /^Delete log from/ })).toHaveCount(1)
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeFocused()

  // Deleting the last log leaves the empty state with the heading focused.
  await page.getByRole('button', { name: /^Delete log from/ }).click()
  await page.getByRole('dialog', { name: 'Delete this log?' }).getByRole('button', { name: 'Delete log' }).click()
  await expect(page.getByText('No logs yet')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Progress', level: 1 })).toBeFocused()
})

test('journal delete labels differ per entry and focus moves to the heading', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Journal', exact: true }).click()
  for (const text of ['Felt great after the walk', 'Appetite was low today']) {
    await page.getByPlaceholder(/Noticed your clothes/).fill(text)
    await page.getByRole('button', { name: 'Save journal entry' }).click()
  }

  const labels = await page.getByRole('button', { name: /^Delete entry from/ }).evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))
  expect(new Set(labels).size).toBe(2)

  await page.getByRole('button', { name: /Delete entry from .*Appetite was low/ }).click()
  await page.getByRole('dialog', { name: 'Delete this entry?' }).getByRole('button', { name: 'Delete entry' }).click()
  await expect(page.getByText('Appetite was low today')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Journal', level: 1 })).toBeFocused()
})

test('treatment start in the future never shows negative weeks', async ({ page }) => {
  await setUp(page)
  await saveLog(page, '13', '10')
  // Seed a future start date directly, as an imported backup could.
  await page.evaluate(() => {
    const raw = JSON.parse(window.localStorage.getItem('broono-store') as string)
    raw.state.profile.treatmentStartDate = '2099-01-01'
    window.localStorage.setItem('broono-store', JSON.stringify(raw))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  await expect(page.getByText('on treatment')).toBeVisible()
  const weeks = page.locator('.stat-tile-label', { hasText: 'Weeks' }).locator('xpath=following-sibling::p[1]')
  await expect(weeks).toHaveText('0')
})

const viewports = [
  { name: '360x740 small Android', width: 360, height: 740 },
  { name: '390x844 phone', width: 390, height: 844 },
  { name: '844x390 landscape phone', width: 844, height: 390 },
  { name: '820x1180 tablet portrait', width: 820, height: 1180 },
  { name: '1180x820 tablet landscape', width: 1180, height: 820 },
  { name: '1440x900 desktop', width: 1440, height: 900 },
]

for (const viewport of viewports) for (const colorScheme of ['light', 'dark'] as const) {
  test(`main tabs fit ${viewport.name} with 44px touch targets (${colorScheme})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await page.emulateMedia({ colorScheme })
    await setUp(page)
    await saveLog(page, '13', '10')

    const tabs: { name: string; open: () => Promise<void> }[] = [
      { name: 'Home', open: () => page.getByRole('button', { name: 'Home', exact: true }).click() },
      { name: 'Log', open: () => page.getByRole('button', { name: 'Log', exact: true }).click() },
      { name: 'Progress', open: () => page.getByRole('button', { name: 'Progress', exact: true }).click() },
      { name: 'Guide', open: () => page.getByRole('button', { name: 'Guide', exact: true }).click() },
      { name: 'Journal', open: () => page.getByRole('button', { name: 'Journal', exact: true }).click() },
      { name: 'Settings', open: () => openSettings(page) },
    ]

    for (const tab of tabs) {
      await tab.open()
      await page.waitForTimeout(500) // page-enter animation
      const result = await page.evaluate(async () => {
        const main = document.querySelector('main') as HTMLElement
        const small: string[] = []
        const controls = document.querySelectorAll<HTMLElement>('button, a[href], input:not([type=hidden]):not([type=radio]):not([type=checkbox]):not([type=range]), select, textarea, summary')
        for (const el of controls) {
          if (el.closest('[hidden], dialog:not([open])')) continue
          const rect = el.getBoundingClientRect()
          if (rect.width === 0 || rect.height === 0) continue
          if (rect.width < 43.5 || rect.height < 43.5) small.push(`${el.tagName} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? ''} ${Math.round(rect.width)}x${Math.round(rect.height)}`)
        }
        // Scrolled to the end, the last content must clear the floating nav.
        main.scrollTop = main.scrollHeight
        await new Promise((resolve) => setTimeout(resolve, 600)) // smooth scrolling settles
        const nav = document.querySelector('.bottom-nav .nav-glass') as HTMLElement | null
        const last = Array.from(main.querySelectorAll<HTMLElement>('*')).filter((el) => el.getBoundingClientRect().height > 0 && el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true })).reduce((max, el) => Math.max(max, el.getBoundingClientRect().bottom), 0)
        const navTop = nav ? nav.getBoundingClientRect().top : Infinity
        return {
          hiddenBehindNav: last - navTop,
          pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
          mainOverflow: main.scrollWidth - main.clientWidth,
          small,
        }
      })
      expect(result.pageOverflow, `${tab.name} page overflow`).toBeLessThanOrEqual(0)
      expect(result.mainOverflow, `${tab.name} main overflow`).toBeLessThanOrEqual(0)
      expect(result.hiddenBehindNav, `${tab.name} content hidden behind nav`).toBeLessThanOrEqual(1)
      expect(result.small, `${tab.name} small touch targets`).toEqual([])
    }
  })
}

test('progress stat values stay on one line at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setUp(page)
  await saveLog(page, '13', '10')
  await page.getByRole('button', { name: 'Progress', exact: true }).click()
  const value = page.locator('.stat-tile-value', { hasText: '13 st 10 lbs' })
  await expect(value).toBeVisible()
  const box = await value.boundingBox()
  const lineHeight = await value.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight))
  expect(box!.height).toBeLessThanOrEqual(lineHeight * 1.5)
  expect(await value.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})
