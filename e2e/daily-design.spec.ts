import { test, expect } from '@playwright/test'

test('Daily changes camera preference and swaps the revealed photos without changing either post', async ({
  page,
}) => {
  const tap = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.clock.install({ time: new Date(2026, 1, 12, 12) })
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await tap('Switch apps')
  await tap('Daily')

  const shutter = page.getByLabel('Take a photo')
  await expect(shutter).toHaveAttribute('capture', 'environment')
  await tap('Use front camera')
  await expect(shutter).toHaveAttribute('capture', 'user')
  await shutter.setInputFiles('public/sample/1495474472287-4d71bcdd2085.jpg')
  await tap('Post photo')
  await tap('Switch profile')
  await tap('Kai')
  await expect(shutter).toHaveAttribute('capture', 'environment')
  await expect(page.getByText('Post to reveal')).toBeVisible()
  await expect(page.locator('.daily img')).toHaveCount(0)

  await page
    .getByLabel('Choose from library')
    .setInputFiles('public/sample/1476514525535-07fb3b4ae5f1.jpg')
  await tap('Post photo')
  const caption = page.locator('.daily-moment figcaption')
  await expect(caption).toContainText('Ari')
  await tap('Show Kai’s photo larger')
  await expect(caption).toContainText('Kai')
  await tap('Show Ari’s photo larger')
  await expect(caption).toContainText('Ari')
  await expect(shutter).toHaveCount(0)

  await page.clock.fastForward(86_400_000)
  await expect(shutter).toHaveCount(1)
  await tap('Show Kai’s photo larger on 2026-02-12')
  await expect(caption).toContainText('Kai')
})
