import { expect, test, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const select = async (page: Page, name: string) => {
  await button(page, 'Switch apps').click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}
const profile = async (page: Page, name: string) => {
  await button(page, 'Switch profile').click()
  await button(page, name).click()
  await expect(button(page, 'Switch profile')).toHaveText(name)
}
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 1, 12, 12) })
  await page.route('**/api/album', (route) =>
    route.fulfill({ body: 'null', contentType: 'application/json' }),
  )
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})

test('fresh install opens Photos, keeps the current slide across apps and remembers hidden apps', async ({
  page,
}, info) => {
  const first = page.getByRole('article').first()
  await expect(first.getByRole('img').first()).toBeVisible()
  await expect
    .poll(() =>
      first
        .locator('img')
        .first()
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0)
  const shot = async (name: string) =>
    page.screenshot({ animations: 'disabled', path: info.outputPath(name + '.png'), scale: 'css' })
  await shot('feed')
  if (info.project.name === 'iPhone')
    execFileSync(process.execPath, ['scripts/ios-dark.mjs', info.outputPath('feed.png')])
  await first.getByRole('button', { name: 'Show slide 2' }).click()
  await expect(first.getByText('2/2')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await button(page, 'Switch apps').click()
  await expect(button(page, 'Edit apps')).toBeVisible()
  await shot('apps')
  await button(page, 'Edit apps').click()
  await button(page, 'Daily').click()
  await button(page, 'Done').click()
  await expect(button(page, 'Daily')).toHaveCount(0)
  await button(page, 'Connect').click()
  await expect(page.getByLabel('Your answer')).toBeVisible()
  await button(page, 'Back to Photos').click()
  await expect(first.getByText('2/2')).toBeVisible()
  await select(page, 'Workouts')
  await page.reload()
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
  await button(page, 'Switch apps').click()
  await expect(button(page, 'Daily')).toHaveCount(0)
  await button(page, 'Edit apps').click()
  await button(page, 'Daily').click()
  await button(page, 'Done').click()
  await expect(button(page, 'Daily')).toBeVisible()
})

test('Daily only reveals both compressed photos after the second post, with one each per day', async ({
  page,
}, info) => {
  await select(page, 'Daily')
  const file = page.getByLabel('Choose from library')
  await expect(file).toHaveCount(1)
  await page.screenshot({ animations: 'disabled', path: info.outputPath('daily.png'), scale: 'css' })
  await file.setInputFiles('public/sample/1495474472287-4d71bcdd2085.jpg')
  await expect(page.getByAltText('Your preview')).toBeVisible()
  await button(page, 'Retake').click()
  await file.setInputFiles('public/sample/1502602898657-3e91760cbb34.jpg')
  await button(page, 'Post photo').click()
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await expect(file).toHaveCount(0)
  await profile(page, 'Kai')
  await expect(page.getByText('Post to reveal')).toBeVisible()
  await expect(page.getByAltText('Ari’s daily photo')).toHaveCount(0)
  await page.getByLabel('Take a photo').setInputFiles('public/sample/1499856871958-5b9627545d1a.jpg')
  await button(page, 'Post photo').click()
  await expect(page.getByText('Today, together')).toBeVisible()
  await expect(page.getByAltText('Ari’s daily photo')).toHaveAttribute(
    'src',
    /^data:image\/jpeg;base64,/,
  )
  await page.reload()
  await select(page, 'Daily')
  await expect(page.getByAltText('Kai’s daily photo')).toBeVisible()
  await page.clock.fastForward(86400000)
  await expect(page.getByText('Past pairs')).toBeVisible()
  await expect(file).toHaveCount(1)
})

test('Connect reveals answers only as a pair, persists conversation and restarts at local midnight', async ({
  page,
}, info) => {
  await select(page, 'Connect')
  const input = page.getByLabel('Your answer')
  await expect(input).toBeVisible()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('connect.png'), scale: 'css' })
  await input.fill('Sunday walks')
  await button(page, 'Share answer').click()
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await profile(page, 'Kai')
  await expect(page.getByText('Sunday walks')).toHaveCount(0)
  await expect(input).toHaveValue('')
  await input.fill('A long breakfast')
  await button(page, 'Share answer').click()
  await expect(page.getByText('Today’s answers')).toBeVisible()
  await expect(page.getByText('Sunday walks')).toBeVisible()
  await page.reload()
  await select(page, 'Connect')
  await expect(page.getByText('A long breakfast')).toBeVisible()
  await page.clock.fastForward(86400000)
  await expect(input).toHaveValue('')
  await expect(page.getByText('Past conversations')).toBeVisible()
})

test('Workouts saves sets and a rest timer by profile and shares just a summary', async ({
  page,
}, info) => {
  await select(page, 'Workouts')
  await button(page, 'Complete Dynamic Warm-Up').click()
  await button(page, 'Squat Jumps').click()
  const weight = page.getByLabel('Squat Jumps set 1 weight')
  await weight.fill('30')
  await button(page, 'Complete Squat Jumps set 1').click()
  await page.screenshot({ animations: 'disabled', path: info.outputPath('workouts.png'), scale: 'css' })
  await button(page, 'Start rest').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await page.getByLabel('Session notes').fill('Just for me')
  await button(page, 'Share progress').click()
  await expect(button(page, 'Share progress')).toHaveCount(0)
  await profile(page, 'Kai')
  await expect(page.getByRole('timer')).toHaveCount(0)
  await expect(page.getByLabel('Session notes')).toHaveValue('')
  await expect(page.getByText('Week 1 · Day 1 · 2 of 35 sets complete')).toBeVisible()
  await button(page, 'Scaled').click()
  await profile(page, 'Ari')
  await expect(page.getByRole('timer')).toBeVisible()
  await page.reload()
  await select(page, 'Workouts')
  await button(page, 'Squat Jumps').click()
  await expect(weight).toHaveValue('30')
  await expect(page.getByLabel('Session notes')).toHaveValue('Just for me')
})

test('Together keeps a distinct library when the same browser has another app’s cached album', async ({
  page,
}) => {
  await page.evaluate(async () => {
    const request = indexedDB.open('keyval-store')
    await new Promise<void>((resolve, reject) => {
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('keyval', 'readwrite')
        tx.objectStore('keyval').put(
          { album: { title: 'Different app' }, sources: [] },
          'other.library.1',
        )
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => reject(tx.error)
      }
      request.onerror = () => reject(request.error)
    })
    localStorage.setItem('other.appearance', 'light')
  })
  await page.reload()
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page).toHaveTitle('Together')
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(button(page, 'Switch apps')).toBeInViewport()
  await expect(button(page, 'Activity')).toBeInViewport()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
