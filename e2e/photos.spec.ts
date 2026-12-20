import { expect, test, type Page, type Locator } from '@playwright/test'
import type { Album, Photo } from '../src/model'

const cities = ['Annecy, France', 'Bilbao, Spain', 'Cairo, Egypt']
const photos: Photo[] = cities.flatMap((place, month) =>
  [0, 1].map((minute) => {
    const id = 'photo-' + month + '-' + minute
    return {
      id,
      place,
      url: 'https://lh3.googleusercontent.com/' + id,
      width: 800,
      height: 1000,
      takenAt: Date.UTC(2024, month, 10, 12, minute),
      offset: 0,
    }
  }),
)
const album: Album = { id: 'example', title: 'Ari & Kai', photos, total: photos.length }
const button = (parent: Page | Locator, name: string) =>
  parent.getByRole('button', { name, exact: true })

test.beforeEach(async ({ page, baseURL }) => {
  await page.clock.install({ time: new Date('2026-01-23T12:00:00Z') })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/album') return route.fulfill({ json: album })
    if (url.hostname === 'lh3.googleusercontent.com') {
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="100%" height="100%" fill="navy"/></svg>',
      })
    }
    return url.origin === baseURL ? route.continue() : route.abort()
  })
})

test('a like, a bookmark and a comment survive reopening and can be removed', async ({ page }) => {
  await page.goto('/')
  const post = page.getByRole('article').first()
  const comments = page.getByRole('dialog')
  await button(post, 'Like').click()
  await button(post, 'Save').click()
  await button(post, 'Comment').click()
  await comments.getByRole('textbox').fill('Remember this walk?')
  await button(comments, 'Post').click()
  await expect(comments.getByText('Remember this walk?')).toBeVisible()
  await button(comments, 'Close').click()
  await page.reload()
  await expect(post.getByText('Remember this walk?', { exact: false })).toBeVisible()
  await button(post, 'Unlike').click()
  await button(post, 'Remove from saved').click()
  await button(post, 'Comment').click()
  await button(comments, 'Delete comment').click()
  await expect(comments.getByText('No comments yet')).toBeVisible()
  await button(comments, 'Close').click()
  await page.reload()
  await expect(button(post, 'Like')).toBeVisible()
  await expect(button(post, 'Save')).toBeVisible()
  await expect(post).not.toContainText('Remember this walk?')
})

test('a carousel moves between distinct photos without changing posts', async ({ page }) => {
  await page.goto('/')
  const post = page.getByRole('article').first()
  const first = button(post, 'Photo 1 of 2').getByRole('img')
  const second = button(post, 'Photo 2 of 2').getByRole('img')
  await expect(first).toBeInViewport({ ratio: 0.5 })
  await expect(first).toHaveAttribute('src', /-0=/)
  await button(post, 'Show slide 2').click()
  await expect(post.getByText('2/2')).toBeVisible()
  await expect(second).toBeInViewport({ ratio: 0.5 })
  await expect(second).toHaveAttribute('src', /-1=/)
  await button(post, 'Show slide 1').click()
  await expect(post.getByText('1/2')).toBeVisible()
  await expect(first).toBeInViewport({ ratio: 0.5 })
})

test('a story can pause, step back and forth, and react to its post', async ({ page, hasTouch }) => {
  const press = (control: Locator) => (hasTouch ? control.tap() : control.click())
  await page.goto('/')
  await button(page, 'View story: Annecy').click()
  const story = page.getByRole('dialog')
  await button(story, 'Pause story').click()
  await expect(button(story, 'Play story')).toBeVisible()
  const picture = story.getByRole('img', { name: /Annecy/ })
  await expect(picture).toHaveAttribute('src', /photo-0-0=/)
  await press(button(story, 'Next photo'))
  await expect(picture).toHaveAttribute('src', /photo-0-1=/)
  await press(button(story, 'Previous photo'))
  await expect(picture).toHaveAttribute('src', /photo-0-0=/)
  await button(story, 'Like story').click()
  await button(story, 'Close story').click()
  const post = page.getByRole('article').filter({ hasText: 'Annecy, France' })
  await expect(button(post, 'Unlike')).toBeVisible()
})

test('shuffle changes the lead post and both chronological modes preserve capture dates', async ({
  page,
}) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await expect(first).toBeVisible()
  const original = await first.getAttribute('aria-label')
  await button(page, 'Shuffle').click()
  await expect(first).not.toHaveAttribute('aria-label', original!)
  await button(page, 'Choose feed').click()
  await page.getByText('Latest first', { exact: true }).click()
  await expect(first).toContainText('Cairo, Egypt')
  await button(page, 'Choose feed').click()
  await page.getByText('Oldest first', { exact: true }).click()
  await expect(first).toContainText('Annecy, France')
})

test('double tapping a photo likes it and repeating the gesture keeps the like', async ({ page }) => {
  await page.goto('/')
  const post = page.getByRole('article').first()
  const photo = button(post, 'Photo 1 of 2')
  await photo.dblclick()
  await expect(button(post, 'Unlike')).toBeVisible()
  await photo.dblclick()
  await expect(button(post, 'Unlike')).toBeVisible()
})

test('setup accepts a shared Google Photos link, picks the second partner and can disconnect', async ({
  page,
}) => {
  const link = 'https://photos.app.goo.gl/ExampleAlbum'
  await page.route('**/api/album', (route) =>
    route.fulfill({ json: route.request().postDataJSON().link === link ? album : null }),
  )
  await page.goto('/')
  await button(page, 'Connect album').click()
  const input = page.getByLabel('Google Photos album link')
  await input.fill('https://example.com/photos')
  await button(page, 'Connect album').click()
  await expect(page.getByRole('alert')).toContainText('Google Photos')
  await input.fill(link)
  await button(page, 'Connect album').click()
  await button(page, 'Kai').click()
  await button(page, 'Profile').click()
  await expect(button(page, 'Liked by Kai')).toBeVisible()
  await button(page, 'Edit profile').click()
  await button(page, 'Disconnect album').click()
  await expect(page.getByText('Disconnect this album?')).toBeVisible()
  await button(page, 'Disconnect album').click()
  await expect(input).toHaveValue('')
  await page.reload()
  await expect(input).toBeVisible()
})

test('switching profiles keeps likes in the activity feed and separates bookmarks', async ({ page }) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await button(first, 'Like').click()
  await button(first, 'Save').click()
  await button(page, 'Saved').click()
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(1)
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  await button(page, 'Use profile Kai').click()
  await button(page, 'Save profile').click()
  await expect(button(page, 'Liked by Kai')).toBeVisible()
  await button(page, 'Saved').click()
  await expect(page.getByText('Save your favorites')).toBeVisible()
  await button(page, 'Home').click()
  await expect(button(page, 'Activity')).toHaveAccessibleDescription('New activity')
  await button(page, 'Activity').click()
  await expect(page.locator('[aria-description="New activity"]')).toHaveCount(0)
  const activity = page.getByRole('main').getByRole('button', { name: /Ari liked a post/ })
  await activity.click()
  const detail = page.getByRole('dialog')
  await expect(detail.getByText('Liked by Ari')).toBeVisible()
  await button(detail, 'Like').click()
  await expect(detail.getByText(/Liked by you and Ari/)).toBeVisible()
})

test('Explore opens a place search and each result opens at the right photo', async ({ page }) => {
  await page.goto('/')
  await button(page, 'Explore').click()
  await page.getByRole('main').getByText('Bilbao, Spain').click()
  const search = page.getByRole('searchbox')
  await expect(search).toHaveValue('Bilbao, Spain')
  await search.fill('Annecy January')
  const matches = page.getByRole('main').getByRole('img', { name: /Annecy/ })
  await expect(matches).toHaveCount(2)
  await matches.last().click()
  const detail = page.getByRole('dialog')
  await expect(detail.getByText('2/2')).toBeVisible()
  await expect(button(detail, 'Photo 2 of 2')).toBeInViewport({ ratio: 0.5 })
  await button(detail, 'Show slide 1').click()
  await expect(detail.getByText('1/2')).toBeVisible()
  await button(detail, 'Comment').click()
  const comments = page.getByRole('dialog', { name: 'Comments' })
  await button(comments, 'Close').click()
  await expect(detail.getByText('1/2')).toBeVisible()
  await expect(button(detail, 'Photo 1 of 2')).toBeInViewport({ ratio: 0.5 })
  await button(detail, 'Close').click()
  await search.fill('Unknown place')
  await expect(page.getByText('No results')).toBeVisible()
  await button(page, 'Clear search').click()
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(3)
})

test('refresh recovers from a partial album and keeps reactions on their original posts', async ({
  page,
}) => {
  await page.goto('/')
  const original = page.getByRole('article').filter({ hasText: 'Annecy, France' })
  await button(original, 'Like').click()
  const extra = { ...photos[0], id: 'new', takenAt: Date.UTC(2025, 1, 1), place: 'Lima, Peru' }
  const updated = { ...album, photos: [...photos, extra], total: album.total + 1 }
  await page.route('**/api/album', (route) => route.fulfill({ json: updated }))
  await page.route(
    '**/api/album',
    (route) => route.fulfill({ json: { ...album, photos: photos.slice(0, 2) } }),
    { times: 1 },
  )
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  const settings = page.getByRole('dialog')
  await button(settings, 'Refresh album').click()
  await expect(settings.getByRole('alert')).toContainText('Refresh interrupted')
  await button(settings, 'Close').click()
  await button(page, 'Home').click()
  await expect(page.getByRole('article')).toHaveCount(3)
  await button(page, 'Retry').click()
  await expect(page.getByRole('article')).toHaveCount(4)
  await expect(page.getByRole('article').filter({ hasText: 'Lima, Peru' })).toBeVisible()
  await expect(button(original, 'Unlike')).toBeVisible()
})

test('the open feed rotates at local midnight and resets viewed stories', async ({ page }) => {
  await page.clock.setSystemTime(new Date('2026-01-23T23:59:45'))
  await page.goto('/')
  const story = button(page, 'View story: Annecy')
  const first = page.getByRole('article').first()
  await expect(first).toBeVisible()
  const label = await first.getAttribute('aria-label')
  await story.click()
  await expect(page.getByRole('dialog').getByRole('img', { name: /Annecy/ })).toBeVisible()
  await button(page, 'Close story').click()
  await expect(story.locator('.ring')).toHaveClass(/seen/)
  await page.clock.fastForward(18_000)
  await expect(first).not.toHaveAttribute('aria-label', label!)
  await expect(story.locator('.ring')).not.toHaveClass(/seen/)
})

test('privacy settings that block local storage do not prevent browsing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError')
      },
    })
  })
  await page.goto('/')
  const post = page.getByRole('article').first()
  await button(post, 'Like').click()
  await expect(button(post, 'Unlike')).toBeVisible()
  await button(page, 'Shuffle').click()
  await expect(page.getByRole('article')).toHaveCount(3)
})

const primaryLink = 'https://photos.app.goo.gl/OurPhotos'
const secondaryLink = 'https://photos.app.goo.gl/SummerPhotos'

async function mockTwoAlbums(page: Page, connected: boolean) {
  const shared = { ...photos[0], contentKey: 'a'.repeat(27) }
  const primary = { ...album, photos: [shared, ...photos.slice(1)] }
  const duplicate = { ...shared, id: 'copy', url: 'https://lh3.googleusercontent.com/copy' }
  const extra = {
    ...shared,
    id: 'summer',
    url: 'https://lh3.googleusercontent.com/summer',
    contentKey: 'b'.repeat(27),
    takenAt: Date.UTC(2025, 6, 1),
    place: 'Lima, Peru',
  }
  const summer: Album = { id: 'second', title: 'Summer', photos: [duplicate, extra], total: 2 }
  await page.route('**/api/album', (route) => {
    const { link } = route.request().postDataJSON()
    if (link === secondaryLink) return route.fulfill({ json: summer })
    if (link === primaryLink || (connected && !link)) return route.fulfill({ json: primary })
    return route.fulfill({ json: null })
  })
}

test('adding and removing a second album keeps one copy of a shared photo and preserves activity', async ({
  page,
}) => {
  await mockTwoAlbums(page, true)
  await page.goto('/')
  const original = page.getByRole('article').filter({ hasText: 'Annecy, France' })
  const summer = page.getByRole('article').filter({ hasText: 'Lima, Peru' })
  await button(original, 'Like').click()
  await button(original, 'Save').click()
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  const settings = page.getByRole('dialog')
  await button(settings, 'Add album').click()
  const input = settings.getByLabel('Additional album link')
  await input.fill(primaryLink)
  await button(settings, 'Connect album').click()
  await expect(settings.getByRole('alert')).toContainText('already connected')
  await input.fill(secondaryLink)
  await button(settings, 'Connect album').click()
  await expect(button(settings, 'Remove Summer')).toBeVisible()
  await button(settings, 'Close').click()
  await page.reload()
  await expect(summer).toBeVisible()
  await expect(button(original, 'Photo 1 of 2')).toHaveCount(1)
  await expect(button(original, 'Unlike')).toBeVisible()
  await expect(button(original, 'Remove from saved')).toBeVisible()
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  await button(settings, 'Remove Summer').click()
  await button(settings, 'Remove album').click()
  await expect(button(settings, 'Disconnect album')).toBeVisible()
  await button(settings, 'Close').click()
  await page.reload()
  await expect(button(original, 'Unlike')).toBeVisible()
  await expect(button(original, 'Remove from saved')).toBeVisible()
  await expect(summer).toHaveCount(0)
})

test('importing a setup file opens both shared albums under the selected partner', async ({ page }) => {
  await mockTwoAlbums(page, false)
  await page.goto('/')
  await button(page, 'Connect album').click()
  await page.getByLabel('Import setup file').setInputFiles({
    name: 'setup.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from([primaryLink, secondaryLink].join('\n')),
  })
  await button(page, 'Kai').click()
  await expect(page.getByRole('article').filter({ hasText: 'Lima, Peru' })).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(4)
  await button(page, 'Profile').click()
  await expect(button(page, 'Liked by Kai')).toBeVisible()
  await button(page, 'Search').click()
  await page.getByRole('searchbox').fill('Annecy')
  await expect(page.getByRole('main').getByRole('img', { name: /Annecy/ })).toHaveCount(2)
})

test('motion clips load only on tap and preserve the still on video failure', async ({ page }) => {
  const photo = { ...photos[0], video: true }
  let requests = 0
  await page.route('**/api/album', (route) =>
    route.fulfill({ json: { ...album, photos: [photo], total: 1 } }),
  )
  await page.route('**/*=dv', (route) => {
    requests++
    return route.fulfill({ status: 404 })
  })
  await page.goto('/')
  const post = page.getByRole('article')
  await expect(button(post, 'Play Live Photo')).toBeVisible()
  expect(requests).toBe(0)
  await button(post, 'Play Live Photo').click()
  await expect(post.getByRole('link', { name: 'Download clip' })).toHaveAttribute(
    'href',
    photo.url + '=dv',
  )
  expect(requests).toBeGreaterThan(0)
  await expect(post.locator('.photo-tap img')).toBeVisible()
  await button(page, 'Switch apps').click()
  await button(page.getByRole('dialog'), 'Daily').click()
  await expect(page.locator('.live-clip')).toHaveCount(0)
  await button(page, 'Back to Photos').click()
  await expect(button(post, 'Play Live Photo')).toBeVisible()
  const before = requests
  await button(post, 'Like').click()
  await expect(button(post, 'Unlike')).toBeVisible()
  expect(requests).toBe(before)
})

test('the opening portrait keeps its date above the iPhone home indicator and navigation', async ({
  page,
}) => {
  await page.goto('/')
  await page.addStyleTag({ content: ':root { --top: 59px; --bottom: 34px; }' })
  await expect(page.getByRole('article').first()).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [393, 852],
    [402, 874],
    [430, 932],
  ]) {
    await page.setViewportSize({ width, height })
    const { clearance, overflow } = await page.evaluate(() => {
      const nav = document.querySelector('nav')!.getBoundingClientRect()
      const date = document.querySelector('.post-date')!.getBoundingClientRect()
      return {
        clearance: nav.top - date.bottom,
        overflow: document.documentElement.scrollWidth - innerWidth,
      }
    })
    expect(overflow).toBe(0)
    expect(clearance).toBeGreaterThanOrEqual(6)
  }
})

test('scrolling through a long album and resizing the viewport preserve the selected slide', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const shots = Array.from({ length: 72 }, (_, i) => ({
    ...photos[i % 2],
    id: 'capture-' + i,
    takenAt: Date.UTC(2025, 1, Math.floor(i / 2) + 1, 10, i % 2),
  }))
  await page.route('**/api/album', (route) =>
    route.fulfill({ json: { ...album, photos: shots, total: shots.length } }),
  )
  await page.setViewportSize({ width: 393, height: 852 })
  await page.goto('/')
  const posts = page.getByRole('article')
  await posts.first().waitFor()
  for (let size = 12; size <= 36; size += 6) {
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await expect(posts.nth(size - 1)).toBeAttached()
  }
  const last = posts.last()
  await button(last, 'Show slide 2').click()
  await expect(last.getByText('2/2')).toBeVisible()
  await expect(button(last, 'Photo 2 of 2')).toBeInViewport({ ratio: 0.8 })
  await page.setViewportSize({ width: 430, height: 932 })
  await last.scrollIntoViewIfNeeded()
  await expect(button(last, 'Photo 2 of 2')).toBeInViewport({ ratio: 0.8 })
  expect(errors).toEqual([])
})

async function expectScheme(page: Page, scheme: 'dark' | 'light') {
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-theme', scheme)
  await expect(root).toHaveCSS(
    'background-color',
    scheme === 'dark' ? 'rgb(0, 0, 0)' : 'rgb(255, 255, 255)',
  )
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    scheme === 'dark' ? '#000000' : '#ffffff',
  )
}

async function appearanceSettings(page: Page) {
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  return page.getByRole('group', { name: 'Appearance' })
}

test('Together starts dark on a light phone and remembers Light across feed, comments and stories', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await mockTwoAlbums(page, false)
  await page.goto('/')
  await button(page, 'Connect album').click()
  const input = page.getByLabel('Google Photos album link')
  await expect(input).toBeVisible()
  await expectScheme(page, 'dark')
  await input.fill(primaryLink)
  await button(page, 'Connect album').click()
  await button(page, 'Ari').click()
  const post = page.getByRole('article').first()
  const dialog = page.getByRole('dialog')
  await button(post, 'Comment').click()
  await expect(dialog).toHaveCSS('color-scheme', 'dark')
  await button(dialog, 'Close').click()

  const settings = await appearanceSettings(page)
  await expect(settings.getByRole('radio', { name: 'Dark' })).toBeChecked()
  await settings.getByRole('radio', { name: 'Light' }).check()
  await expectScheme(page, 'light')
  await expect(dialog).toHaveCSS('color-scheme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.reload()
  await expect(post).toBeVisible()
  await expectScheme(page, 'light')
  await button(post, 'Comment').click()
  await expect(dialog).toHaveCSS('color-scheme', 'light')
  await button(dialog, 'Close').click()
  await button(page, 'View story: Annecy').click()
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000')
  await button(dialog, 'Close story').click()
  await expectScheme(page, 'light')
})

test('System follows live changes and a manual Dark selection overrides a light device', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const settings = await appearanceSettings(page)
  const system = settings.getByRole('radio', { name: 'System' })
  await system.check()
  await expectScheme(page, 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectScheme(page, 'dark')
  await expect(system).toBeChecked()
  await page.reload()
  await appearanceSettings(page)
  await expect(system).toBeChecked()
  await page.emulateMedia({ colorScheme: 'light' })
  await expectScheme(page, 'light')
  await settings.getByRole('radio', { name: 'Dark' }).check()
  await expectScheme(page, 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
  await expectScheme(page, 'dark')
})

test('blocked storage keeps appearance changes in memory and leaves the saved preference intact', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (location.search !== '?blocked') return
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage disabled', 'SecurityError')
      },
    })
  })
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  const settings = await appearanceSettings(page)
  await settings.getByRole('radio', { name: 'Light' }).check()
  await page.goto('/?blocked')
  await expectScheme(page, 'dark')
  await appearanceSettings(page)
  await settings.getByRole('radio', { name: 'System' }).check()
  await expectScheme(page, 'light')
  await button(page.getByRole('dialog'), 'Close').click()
  await button(page, 'Home').click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectScheme(page, 'dark')
  await page.goto('/')
  await expectScheme(page, 'light')
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
})

async function swipe(target: Locator, dx: number, dy: number, finish = 'touchend') {
  return target.evaluate(
    (el, { dx, dy, finish }) => {
      const send = (type: string, x: number, y: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        const touches =
          type === 'touchmove' || type === 'touchstart' ? [{ clientX: x, clientY: y, target: el }] : []
        Object.defineProperty(event, 'touches', { value: touches })
        el.dispatchEvent(event)
        return event.defaultPrevented
      }
      send('touchstart', 200, 200)
      const claimed = send('touchmove', 200 + dx, 200 + dy)
      send(finish, 200 + dx, 200 + dy)
      return claimed
    },
    { dx, dy, finish },
  )
}

test('pull refresh checks the album once and prioritizes new photos without losing likes', async ({
  page,
}) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await button(first, 'Like').click()
  const original = await first.getAttribute('aria-label')
  const requests: number[] = []
  let finish!: () => void
  const wait = new Promise<void>((resolve) => {
    finish = resolve
  })
  const added = { ...photos[0], id: 'new', place: 'Lisbon, Portugal', takenAt: Date.UTC(2020, 1, 2) }
  await page.route('**/api/album', async (route) => {
    const data = route.request().postDataJSON()
    if (data.refresh) requests.push(data.slot)
    await wait
    return route.fulfill({ json: { ...album, photos: [...photos, added], total: 7 } })
  })
  const target = button(first, 'Photo 1 of 2')
  expect(await swipe(target, 1, 2)).toBe(false)
  expect(await swipe(target, 120, 12)).toBe(false)
  await swipe(target, 0, 28)
  await swipe(target, 1, 134, 'touchcancel')
  await page.evaluate(() => window.scrollTo(0, 135))
  expect(await swipe(target, 0, 170)).toBe(false)
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  expect(requests).toEqual([])
  expect(await swipe(target, 1, 145)).toBe(true)
  await expect(page.getByText('Refreshing feed…')).toBeVisible()
  await swipe(target, 0, 130)
  finish()
  await expect(first).toContainText('Lisbon, Portugal')
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  expect(requests).toEqual([0])
  await expect(button(page.getByRole('article', { name: original! }), 'Unlike')).toBeVisible()
})

test('pull remixes For us, keeps chronological order, and recovers offline', async ({ page }) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await expect(first).toBeVisible()
  const initial = await first.getAttribute('aria-label')
  await swipe(first, 5, 140)
  await expect(first).not.toHaveAttribute('aria-label', initial!)
  await button(page, 'Choose feed').click()
  await page.getByText('Latest first', { exact: true }).click()
  await expect(first).toContainText('Cairo, Egypt')
  await page.route('**/api/album', (route) => route.abort(), { times: 1 })
  await swipe(first, 0, 118)
  await expect(button(page, 'Retry')).toBeVisible()
  await expect(first).toContainText('Cairo, Egypt')
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  await swipe(first, 0, 118)
  await expect(button(page, 'Retry')).toHaveCount(0)
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  await expect(first).toContainText('Cairo, Egypt')
  await button(page, 'Choose feed').click()
  await page.getByText('Oldest first', { exact: true }).click()
  await button(page, 'Choose feed').click()
  await button(page, 'Refresh feed').click()
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  await expect(first).toContainText('Annecy, France')
})

test('Home restores the feed and selected slide, retapping goes to top then refreshes', async ({
  page,
}) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await button(first, 'Show slide 2').click()
  await expect(button(first, 'Photo 2 of 2')).toBeInViewport({ ratio: 0.6 })
  await page.evaluate(() => window.scrollTo(0, 360))
  await button(page, 'Saved').click()
  await expect(page.getByRole('heading', { name: 'Saved' })).toBeVisible()
  await button(page, 'Home').click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(360)
  await expect(first).toContainText('2/2')
  await button(page, 'Home').click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  const label = await first.getAttribute('aria-label')
  await button(page, 'Home').click()
  await expect(first).not.toHaveAttribute('aria-label', label!)
})

test('commenting on a story preserves the exact slide and emoji insertion position', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'View story: Annecy').click()
  const story = page.getByRole('dialog', { name: 'Stories' })
  await button(story, 'Pause story').click()
  await button(story, 'Next photo').click()
  const picture = story.getByRole('img', { name: /Annecy/ })
  await expect(picture).toHaveAttribute('src', /photo-0-1=/)
  await button(story, 'Comment on story').click()
  const comments = page.getByRole('dialog', { name: 'Comments' })
  const input = comments.getByRole('textbox')
  await input.fill('us!')
  await input.press('ArrowLeft')
  await button(comments, 'Insert ❤️').click()
  await expect(input).toHaveValue('us❤️!')
  await button(comments, 'Post').click()
  await expect(comments.getByText('us❤️!')).toBeVisible()
  await button(comments, 'Close').click()
  await expect(picture).toHaveAttribute('src', /photo-0-1=/)
  await expect(button(story, 'Play story')).toBeVisible()
  await button(story, 'Close story').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('dragging the comment sheet briefly rebounds, a full downward drag dismisses', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 })
  await page.goto('/')
  await button(page.getByRole('article').first(), 'Comment').click()
  const sheet = page.getByRole('dialog', { name: 'Comments' })
  const title = sheet.getByText('Comments', { exact: true })
  async function drag(distance: number) {
    await title.hover()
    const rect = (await title.boundingBox())!
    await page.mouse.down()
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2 + distance, { steps: 5 })
    await page.mouse.up()
  }
  await drag(16)
  await expect(sheet).toBeVisible()
  await drag(155)
  await expect(sheet).toHaveCount(0)
})

test('holding a grid photo previews it until release and tapping still opens the post', async ({
  page,
}) => {
  await page.goto('/')
  await button(page, 'Profile').click()
  const tile = page.locator('.gallery button').first()
  await tile.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, pointerId: 7 })
  await expect(page.locator('.peek')).toContainText('Cairo, Egypt')
  await tile.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, pointerId: 7 })
  await tile.dispatchEvent('click', { detail: 1 })
  await expect(page.locator('.peek')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await tile.click()
  await expect(page.getByRole('dialog', { name: 'Post' })).toContainText('Cairo, Egypt')
})

test('a pull updates both albums and keeps cached photos from an offline source', async ({ page }) => {
  const requests: number[] = []
  const second = { ...album, id: 'second', title: 'Summer', photos: [photos[4]], total: 1 }
  const first = { ...album, configuredCount: 2, photos: photos.slice(0, 2), total: 2 }
  await page.route('**/api/album', (route) => {
    const { slot, refresh } = route.request().postDataJSON()
    if (refresh) {
      requests.push(slot)
      if (slot === 1) return route.abort()
      return route.fulfill({ json: { ...first, photos: photos.slice(0, 4), total: 4 } })
    }
    return route.fulfill({ json: slot ? second : first })
  })
  await page.goto('/')
  const posts = page.getByRole('article')
  await expect(posts).toHaveCount(2)
  await swipe(posts.first(), 0, 128)
  await expect(posts).toHaveCount(3)
  await expect(page.getByText(/Summer.*Couldn’t connect/)).toBeVisible()
  await expect(posts.filter({ hasText: 'Cairo, Egypt' })).toBeVisible()
  await expect(posts.filter({ hasText: 'Bilbao, Spain' })).toBeVisible()
  expect(requests.sort()).toEqual([0, 1])
})

test('finishing a slow pull keeps the post under your finger as you scroll', async ({ page }) => {
  await page.goto('/')
  const first = page.getByRole('article').first()
  await expect(first).toBeVisible()
  let release!: () => void
  const delay = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/album', async (route) => {
    await delay
    return route.fulfill({ json: album })
  })
  await swipe(first, 0, 129)
  await expect(page.getByText('Refreshing feed…')).toBeVisible()
  await expect(page.getByRole('status')).toHaveCSS('height', '52px')
  await page.evaluate(() => window.scrollTo(0, 260))
  const title = await first.getAttribute('aria-label')
  const rect = await first.boundingBox()
  release()
  await expect(page.getByText('Refreshing feed…')).toHaveCount(0)
  await expect(first).toHaveAttribute('aria-label', title!)
  await expect.poll(async () => Math.abs((await first.boundingBox())!.y - rect!.y)).toBeLessThan(2)
})
