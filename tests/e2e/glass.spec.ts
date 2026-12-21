import { expect, test, type Locator } from '@playwright/test'

// Runs in the "glass" project, with WebGL on: the Liquid Glass layer must actually draw.
// The kit sets data-glass-ready on a host after its first glass frame; it only draws hosts
// that are on screen, and keeps the CSS look on a host whose border or fill it cannot paint.
async function expectGlass(host: Locator) {
  // The landing page swaps its CSS-look button for the kit's once the kit loads, so the
  // element can be replaced mid-scroll: retry the scroll with the check.
  await expect(async () => {
    await host.scrollIntoViewIfNeeded()
    await expect(host).toHaveAttribute('data-glass-ready', '', { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

test('tinted and clear Liquid Glass buttons draw, without console errors', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/')
  expect(await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2')), 'WebGL2 must be available in this project').toBe(true)

  const start = page.getByRole('button', { name: 'Start using Broono' })
  await expectGlass(start)
  await start.click()
  await expect(page.getByText('Welcome to')).toBeVisible()
  await expectGlass(page.getByRole('button', { name: /Continue|Get Started/ }))

  expect(errors).toEqual([])
})
