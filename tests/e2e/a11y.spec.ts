import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Runs axe (WCAG 2.0/2.1 A and AA) on every screen, in light and dark.
// The suite runs with an en-GB locale, so new profiles default to stones and pounds.

async function audit(page: Page, label: string) {
  // Measure contrast on settled colours: wait until every finite animation (page fade-ins,
  // view transitions) has finished. A fixed delay was too short on slow CI runners.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => {
      const iterations = a.effect?.getComputedTiming().iterations
      return iterations === Infinity || a.playState === 'finished' || a.playState === 'idle'
    }),
  )
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  const summary = results.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ') + ' :: ' + (n.any[0]?.message ?? n.all[0]?.message ?? n.failureSummary?.split('\n')[1] ?? '')).join(' | ')}`)
  expect.soft(summary, `axe violations on ${label}`).toEqual([])
}

async function startLocally(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start using Broono' }).click()
  await expect(page.getByText('Welcome to')).toBeVisible()
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`axe ${colorScheme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.emulateMedia({ colorScheme })
      await page.addInitScript((scheme) => window.localStorage.setItem('color-scheme', scheme), colorScheme)
    })

    test('landing, privacy and terms', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByRole('button', { name: 'Start using Broono' })).toBeVisible()
      await audit(page, 'landing')

      await page.goto('/privacy')
      await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible()
      await audit(page, 'privacy')

      await page.goto('/terms/')
      await expect(page.getByRole('heading', { name: 'Terms of Use' })).toBeVisible()
      await audit(page, 'terms')
    })

    test('onboarding steps', async ({ page }) => {
      await startLocally(page)
      for (let step = 0; step < 5; step += 1) {
        await audit(page, `onboarding step ${step + 1}`)
        if (step === 2) {
          const start = page.getByRole('group', { name: 'Starting Weight' })
          await start.getByRole('spinbutton', { name: 'Stones' }).fill('14')
          await start.getByRole('spinbutton', { name: 'Pounds' }).fill('4')
        }
        await page.getByRole('button', { name: /Continue/ }).click()
      }
      await audit(page, 'onboarding review')
    })

    test('app screens and the confirm dialog', async ({ page }) => {
      await startLocally(page)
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
      await audit(page, 'dashboard')

      // Give Progress and Journal real content to check.
      await page.getByRole('button', { name: 'Log', exact: true }).click()
      await audit(page, 'check-in')
      await page.getByRole('radio', { name: 'No injection this time' }).check()
      await page.getByRole('spinbutton', { name: 'Stones' }).fill('13')
      await page.getByRole('spinbutton', { name: 'Pounds' }).fill('10')
      await page.getByRole('button', { name: /Save Log/ }).click()
      await expect(page.getByText('Current Weight')).toBeVisible()
      await audit(page, 'dashboard with data')

      await page.getByRole('button', { name: 'Progress', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Progress' })).toBeVisible()
      await audit(page, 'progress')

      await page.getByRole('button', { name: 'Guide', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Guide', level: 1 })).toBeVisible()
      await audit(page, 'guide')

      await page.getByRole('button', { name: 'Journal', exact: true }).click()
      await page.getByPlaceholder(/Noticed your clothes/).fill('Axe journal entry')
      await page.getByRole('button', { name: 'Save journal entry' }).click()
      await expect(page.getByText('Axe journal entry')).toBeVisible()
      await audit(page, 'journal')

      await page.getByRole('button', { name: 'Open settings' }).click()
      await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
      await audit(page, 'settings')

      await page.getByRole('button', { name: 'Erase data from this device' }).click()
      await expect(page.getByRole('dialog', { name: 'Erase all Broono data?' })).toBeVisible()
      await audit(page, 'confirm dialog')
    })
  })
}
