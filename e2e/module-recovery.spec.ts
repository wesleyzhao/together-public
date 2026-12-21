import { expect, test, type Page } from '@playwright/test'

const dailyChunk = '**/assets/Daily-*.js'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openDaily(page: Page) {
  await button(page, 'Switch apps').click()
  await button(page, 'Daily').click()
  await expect(page.getByRole('alert')).toContainText('Couldn’t open Daily')
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})

test('a failed app download leaves the switcher and the current photo usable', async ({ page }) => {
  const post = page.getByRole('article').first()
  await post.getByRole('button', { name: 'Show slide 2' }).click()
  await expect(post.getByText('2/2')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.route(dailyChunk, (route) => route.fulfill({ status: 503 }))
  await openDaily(page)
  await expect(page.getByRole('alert')).not.toContainText(/https?:|\.js/)
  await button(page, 'Choose another app').click()
  await button(page, 'Connect').click()
  const answer = page.getByLabel('Your answer')
  await answer.fill('A walk before breakfast')
  await button(page, 'Switch profile').click()
  await button(page, 'Kai').click()
  await expect(answer).toHaveValue('')
  await openDaily(page)
  await button(page, 'Back to Photos').click()
  await expect(post.getByText('2/2')).toBeVisible()

  await page.unroute(dailyChunk)
  await page.reload()
  await button(page, 'Switch apps').click()
  await button(page, 'Daily').click()
  await expect(page.getByLabel('Take a photo')).toHaveCount(1)
})

test('a render failure stays with the affected profile and hides error details', async ({ page }) => {
  await page.route(dailyChunk, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `export default function Daily({ library }) {
        if (library.viewer === 0) throw new Error('hidden fixture detail')
        return 'Ready for ' + library.names[library.viewer]
      }`,
    }),
  )
  await openDaily(page)
  await expect(page.locator('body')).not.toContainText('hidden fixture detail')
  await button(page, 'Switch profile').click()
  await button(page, 'Kai').click()
  await expect(page.getByText('Ready for Kai')).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await button(page, 'Back to Photos').click()
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})
