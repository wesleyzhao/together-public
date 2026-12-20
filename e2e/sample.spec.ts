import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})

test('sample stories load local avatars and recover the original local file on retry', async ({
  page,
}) => {
  await page.locator('.story-list button').first().click()
  await button(page, 'Pause story').click()
  const frame = page.locator('.story-picture')
  const avatar = page.locator('.story-heading img')
  await expect
    .poll(() => avatar.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0)
  const original = await frame.getAttribute('src')
  expect(original).toMatch(/^\/sample\/[\w-]+\.jpg$/)
  await frame.dispatchEvent('error')
  await button(page, 'Retry photo').click()
  await expect(frame).toHaveAttribute('src', original!)
  await expect
    .poll(() => frame.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0)
  await expect(page.locator('.story-error')).toHaveCount(0)
})

test('sample controls clear the bottom tabs and the landscape rail fits above the home indicator', async ({
  page,
}) => {
  await page.addStyleTag({ content: ':root{--top:59px;--bottom:34px}' })
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [375, 812],
    [393, 852],
    [402, 874],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const actions = document.querySelector('.actions')!.getBoundingClientRect()
          return document.querySelector('nav')!.getBoundingClientRect().top - actions.bottom
        }),
      )
      .toBeGreaterThanOrEqual(4)
  }
  await page.addStyleTag({ content: ':root{--top:0px;--bottom:21px}' })
  await page.setViewportSize({ width: 852, height: 393 })
  await expect
    .poll(() => button(page, 'Settings').evaluate((node) => node.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(372)
})

test('switching profiles outside Photos leaves a partner’s activity unread until returning', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 560 })
  await page.getByRole('article').first().getByRole('button', { name: 'Like', exact: true }).click()
  await button(page, 'Activity').click()
  await button(page, 'Switch apps').click()
  await button(page, 'Daily').click()
  await button(page, 'Switch profile').click()
  await button(page, 'Kai').click()
  await expect(button(page, 'Switch profile')).toHaveText('Kai')
  await expect(page.locator('.nav-Activity')).toHaveAttribute('aria-description', 'New activity')
  await button(page, 'Back to Photos').click()
  await expect(button(page, 'Activity')).not.toHaveAttribute('aria-description', 'New activity')
})
