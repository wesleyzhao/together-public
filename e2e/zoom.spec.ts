import { test, expect, type Locator } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  const photos = [0, 1].map((index) => ({
    id: 'zoom-' + index,
    url: 'https://lh3.googleusercontent.com/zoom-' + index,
    width: 800,
    height: 1000,
    takenAt: Date.UTC(2024, 1, 1, 12, index),
    offset: 0,
  }))
  await page.route('**/api/album', (route) =>
    route.fulfill({ json: { id: 'together', title: 'Ari & Kai', photos, total: 2 } }),
  )
  await page.route('https://lh3.googleusercontent.com/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><circle cx="300" cy="400" r="60" fill="red"/></svg>',
    }),
  )
  await page.goto('/')
})

async function pinch(image: Locator) {
  await image.scrollIntoViewIfNeeded()
  await image.evaluate((img: HTMLImageElement) => img.decode())
  const { x, y, width, height } = (await image.boundingBox())!
  const canceled = await image.evaluate((img) => {
    const rect = img.getBoundingClientRect()
    function send(type: string, positions: number[], y: number) {
      const touches = positions.map((x) => ({
        target: img,
        clientX: rect.left + x * rect.width,
        clientY: rect.top + y * rect.height,
      }))
      const e = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperty(e, 'touches', { value: touches })
      img.dispatchEvent(e)
      return e.defaultPrevented
    }
    return [
      send('touchstart', [0.2], 0.4),
      send('touchstart', [0.2, 0.4], 0.4),
      send('touchmove', [0.2, 0.6], 0.5),
    ]
  })
  expect(canceled).toEqual([false, true, true])
  const zoomed = image.page().locator('canvas')
  await expect(zoomed).toBeVisible()
  const bounds = (await zoomed.boundingBox())!
  expect(bounds.width).toBeCloseTo(width * 2, 0)
  expect(bounds.x + bounds.width * 0.3).toBeCloseTo(x + width * 0.4, 0)
  expect(bounds.y + bounds.height * 0.4).toBeCloseTo(y + height * 0.5, 0)
}

test('pinch lifts the photo and returns to the same slide without liking it', async ({ page }) => {
  const post = page.getByRole('article')
  const image = post.getByRole('button', { name: 'Photo 1 of 2' }).getByRole('img')
  await pinch(image)
  await image.dispatchEvent('touchend')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(image).toHaveCSS('opacity', '1')
  await expect(post.getByRole('button', { name: 'Like', exact: true })).toBeVisible()
  await post.getByRole('button', { name: 'Show slide 2' }).click()
  await expect(post.getByText('2/2')).toBeVisible()
})

test('a canceled pinch inside the profile post leaves the dialog usable', async ({ page }) => {
  await page.getByRole('button', { name: 'Profile', exact: true }).click()
  await page.locator('.gallery button').first().click()
  const dialog = page.getByRole('dialog')
  const image = dialog.getByRole('button', { name: 'Photo 1 of 2' }).getByRole('img')
  await pinch(image)
  await expect(dialog.locator('canvas')).toBeVisible()
  await image.dispatchEvent('touchcancel')
  await expect(page.locator('canvas')).toHaveCount(0)
  await expect(image).toHaveCSS('opacity', '1')
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(dialog).not.toBeVisible()
})
