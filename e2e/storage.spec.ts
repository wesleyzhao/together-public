import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const album = {
  id: 'example',
  title: 'Ari & Kai',
  total: 1,
  photos: [
    {
      id: 'walk',
      url: '/sample/1499856871958-5b9627545d1a.jpg',
      width: 960,
      height: 1152,
      takenAt: Date.UTC(2025, 7, 24),
      offset: 0,
      place: 'Paris, France',
    },
  ],
}

test('blocked IndexedDB lets Photos open without replacing or clearing a saved album', async ({
  page,
}) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: album }))
  await page.goto('/')
  const post = page.getByRole('article')
  await expect(post).toContainText('Paris, France')

  await page.route('**/api/album', (route) =>
    route.fulfill({
      json: { ...album, id: 'other', photos: [{ ...album.photos[0], place: 'Lisbon, Portugal' }] },
    }),
  )
  await page.evaluate(() => sessionStorage.setItem('blocked', '1'))
  await page.addInitScript(() => {
    const db = window.indexedDB
    Object.defineProperty(window, 'indexedDB', {
      get() {
        if (sessionStorage.getItem('blocked')) throw new DOMException('Blocked', 'SecurityError')
        return db
      },
    })
  })
  await page.reload()
  await expect(post).toContainText('Lisbon, Portugal')
  await expect(page.getByText(/Album setup lasts only until you reload/)).toBeVisible()

  // Regaining access mid-session must not let temporary edits erase the saved album.
  await page.evaluate(() => sessionStorage.removeItem('blocked'))
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  await button(page, 'Save profile').click()
  await button(page, 'Edit profile').click()
  await button(page, 'Disconnect album').click()
  await button(page, 'Disconnect album').click()
  await expect(page.getByLabel('Google Photos album link')).toBeVisible()
  await page.reload()
  await expect(post).toContainText('Paris, France')
  await expect(page.getByText(/Browser storage is blocked/)).toHaveCount(0)
})

test('a failed database read still stops startup before fetching another album', async ({ page }) => {
  let requests = 0
  await page.route('**/api/album', (route) => {
    requests++
    return route.fulfill({ json: album })
  })
  await page.addInitScript(() => {
    IDBObjectStore.prototype.get = () => {
      throw new DOMException('Unreadable', 'SecurityError')
    }
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Your saved data hasn’t been changed')
  await expect(button(page, 'Retry')).toBeVisible()
  expect(requests).toBe(0)
})

test('blocked localStorage still lets a sample user connect and keep an album in IndexedDB', async ({
  page,
}) => {
  await page.route('**/api/album', (route) =>
    route.fulfill({ json: route.request().postDataJSON().link ? album : null }),
  )
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Blocked', 'SecurityError')
      },
    })
  })
  await page.goto('/')
  await button(page, 'Connect album').click()
  await page.getByLabel('Google Photos album link').fill('https://photos.app.goo.gl/example')
  await button(page, 'Connect album').click()
  await button(page, 'Kai').click()
  await expect(page.getByRole('article')).toContainText('Paris, France')
  await expect(page.getByText(/Some sample activity may remain/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('article')).toContainText('Paris, France')
  await button(page, 'Profile').click()
  await expect(button(page, 'Liked by Kai')).toBeVisible()
  const deletes: string[] = []
  await page.exposeFunction('observeDelete', (key: string) => deletes.push(key))
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (key) {
      void (window as unknown as { observeDelete: (key: string) => void }).observeDelete(String(key))
      return original.call(this, key)
    }
  })
  await button(page, 'Edit profile').click()
  await button(page, 'Disconnect album').click()
  await button(page, 'Disconnect album').click()
  await expect(page.getByText(/Couldn’t remove local data/)).toBeVisible()
  expect(deletes).toEqual([])
})

test('a failed bookmark write can recover before relaunch without reporting success', async ({
  page,
}) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: album }))
  await page.goto('/')
  await expect(page.getByRole('article')).toBeVisible()
  const blocked = await page.evaluateHandle(() => {
    const save = Storage.prototype.setItem
    const state = { blocked: true }
    Storage.prototype.setItem = function (key, value) {
      if (state.blocked && key.startsWith('together.social.'))
        throw new DOMException('Full', 'QuotaExceededError')
      save.call(this, key, value)
    }
    return state
  })
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toContainText('only in memory')
  await expect(page.locator('.toast')).toContainText('only in memory')
  await blocked.evaluate((s) => {
    s.blocked = false
  })
  await button(page, 'Retry save').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Remove from saved')).toBeVisible()
})
