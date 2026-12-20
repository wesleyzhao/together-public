import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import type { SyncBridge } from '../src/social'

type Sync = Parameters<SyncBridge['sync']>[0]
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const hash = (value: string) => createHash('sha256').update(value).digest('hex')

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 1, 12, 12))
})

async function connectPhone(page: Page, sync: (request: Sync) => unknown) {
  const meta: unknown[] = ['couple', 'Sam & Jo']
  meta[21] = 1
  const photo = ['photo', ['https://lh3.googleusercontent.com/couple', 960, 1152], Date.UTC(2025, 5, 27)]
  const album = JSON.stringify([null, [photo], null, meta])
  await page.route('https://lh3.googleusercontent.com/**', (route) =>
    route.fulfill({ path: 'public/sample/1499856871958-5b9627545d1a.jpg' }),
  )
  await page.route('**/api/album', (route) => route.abort())
  await page.exposeFunction('syncPhone', sync)
  await page.exposeFunction('hashValues', (values: string[]) => ({ digests: values.map(hash) }))
  await page.addInitScript((album) => {
    const plugins = { App: [], GooglePhotos: ['request'], TogetherSync: ['hash', 'sync'] }
    Object.assign(window, {
      webkit: { messageHandlers: { bridge: {} } },
      Capacitor: {
        PluginHeaders: Object.entries(plugins).map(([name, methods]) => ({
          name,
          methods: [
            { name: 'addListener' },
            { name: 'removeListener' },
            ...methods.map((name) => ({ name, rtype: 'promise' })),
          ],
        })),
        nativeCallback: () => 1,
        nativePromise(_plugin: string, method: string, options: { values: string[] }) {
          if (method === 'hash') return Reflect.get(window, 'hashValues')(options.values)
          if (method === 'sync') return Reflect.get(window, 'syncPhone')(options)
          return { data: 'AF_initDataCallback({data:' + album + ',sideChannel:{}})' }
        },
      },
    })
  }, album)
  await page.goto('/')
  await button(page, 'Connect album').click()
  await page.getByLabel('Google Photos album link').fill('https://photos.app.goo.gl/example')
  await button(page, 'Connect album').click()
  await button(page, 'Jo').click()
}

// Observe actual writes, including temporary ones a cleanup on exit might otherwise conceal.
function watchWrites(page: Page) {
  return page.evaluateHandle(() => {
    const writes: string[] = []
    function observe(target: object, methods: string[]) {
      for (const method of methods) {
        const original = Reflect.get(target, method)
        Reflect.set(target, method, function (this: unknown, ...args: unknown[]) {
          writes.push(method)
          return Reflect.apply(original, this, args)
        })
      }
    }
    observe(Storage.prototype, ['setItem', 'removeItem', 'clear'])
    observe(IDBObjectStore.prototype, ['put', 'add', 'delete', 'clear'])
    return writes
  })
}

function controls(page: Page) {
  const click = (name: string) => button(page, name).click()
  const select = async (app: string) => {
    await click('Switch apps')
    await page.getByRole('dialog').getByRole('button', { name: app, exact: true }).click()
  }
  const answer = async (text: string) => {
    await page.getByLabel('Your answer').fill(text)
    await click('Share answer')
  }
  return { click, select, answer }
}

test('both practice profiles share only in memory while the connected album keeps its outbox', async ({
  page,
}) => {
  const { click, select, answer } = controls(page)
  const calls: Sync[] = []
  let offline = true
  await connectPhone(page, (request) => {
    calls.push(request)
    if (offline && request.entries.length) throw new Error('Offline')
    return { connected: true, entries: [] }
  })
  await click('Save')
  await click('Like')
  await select('Connect')
  await answer('A real answer')
  await expect(page.getByText('Waiting for Sam')).toBeVisible()
  await click('Sync now')
  await expect(page.getByText('Sync paused')).toBeVisible()
  await expect.poll(() => calls.at(-1)?.entries.length).toBe(2)
  const pending = calls.at(-1)!
  const count = calls.length
  const writes = await watchWrites(page)

  await select('Try both profiles')
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await click('Switch profile')
  await click('Kai')
  await page.getByRole('article').first().getByRole('button', { name: 'Like', exact: true }).click()
  await select('Workouts')
  await page.getByLabel('Session notes').fill('Practice note')
  await select('Connect')
  await answer('Practice with Kai')
  await expect(page.getByText('Waiting for Ari')).toBeVisible()
  await click('Switch profile')
  await click('Ari')
  await expect(page.getByText('Practice with Kai')).toHaveCount(0)
  await answer('Practice with Ari')
  await expect(page.getByText('Practice with Kai')).toBeVisible()
  await expect(page.getByText('Practice with Ari')).toBeVisible()
  await select('Workouts')
  await expect(page.getByLabel('Session notes')).toHaveValue('')
  expect(calls).toHaveLength(count)
  expect(await writes.jsonValue()).toEqual([])

  offline = false
  await select('Exit practice')
  await expect(button(page, 'Remove from saved')).toBeVisible()
  await expect(button(page, 'Unlike')).toBeVisible()
  // CloudKit may have committed the first request before its response was lost.
  // The native retry check requires the same ID and byte-for-byte payload.
  await expect.poll(() => calls.slice(count).find((call) => call.entries.length)).toEqual(pending)
  await select('Connect')
  await expect(button(page, 'Switch profile')).toHaveText('Jo')
  await expect(page.getByText('A real answer')).toBeVisible()
  await expect(page.getByText(/Practice with/)).toHaveCount(0)

  await select('Try both profiles')
  await select('Connect')
  await expect(page.getByLabel('Your answer')).toHaveValue('')
  await page.reload()
  await expect(button(page, 'Remove from saved')).toBeVisible()
  await select('Connect')
  await expect(page.getByText('A real answer')).toBeVisible()
})

test('Ari and Kai try all four apps together and leave no activity for the next session', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const { click, select, answer } = controls(page)
  const post = page.getByRole('article').first()
  const action = (name: string) => post.getByRole('button', { name, exact: true })
  const photo = async (file: string) => {
    await page.getByLabel('Choose from library').setInputFiles('public/sample/' + file)
    await click('Post photo')
  }
  const notes = page.getByLabel('Session notes')
  const weight = page.getByLabel('Squat Jumps set 1 weight')
  const summary = page.getByText('Week 1 · Day 1 · 1 of 35 sets complete')

  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await action('Save').click()
  const writes = await watchWrites(page)
  await select('Try both profiles')
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await action('Save').click()
  await action('Like').click()
  await select('Daily')
  await photo('1495474472287-4d71bcdd2085.jpg')
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await select('Connect')
  await answer('Walk by the lake')
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await select('Workouts')
  await click('Squat Jumps')
  await weight.fill('30')
  await click('Complete Squat Jumps set 1')
  await notes.fill('Private training note')
  await click('Share progress')
  await expect(button(page, 'Share progress')).toHaveCount(0)

  await click('Switch profile')
  await click('Kai')
  await expect(summary).toHaveText('Ari Week 1 · Day 1 · 1 of 35 sets complete')
  await expect(notes).toHaveValue('')
  await click('Squat Jumps')
  await expect(weight).toHaveValue('')
  await select('Photos')
  await expect(post).toContainText('Liked by Ari')
  await expect(action('Save')).toBeVisible()
  await select('Daily')
  await expect(page.getByText('Post to reveal')).toBeVisible()
  await expect(page.getByAltText('Ari’s daily photo')).toHaveCount(0)
  await photo('1502602898657-3e91760cbb34.jpg')
  await expect(page.getByText('Today, together')).toBeVisible()
  await expect(page.getByAltText('Ari’s daily photo')).toBeVisible()
  await expect(page.getByAltText('Kai’s daily photo')).toBeVisible()
  await select('Connect')
  await expect(page.getByText('Answer to reveal Ari’s reply')).toBeVisible()
  await expect(page.getByText('Walk by the lake')).toHaveCount(0)
  await answer('Picnic at sunset')
  await expect(page.getByText('Walk by the lake')).toBeVisible()
  await expect(page.getByText('Picnic at sunset')).toBeVisible()
  expect(await writes.jsonValue()).toEqual([])

  await select('Exit practice')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
  await expect(action('Remove from saved')).toBeVisible()
  await expect(action('Like')).toBeVisible()
  await select('Try both profiles')
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await expect(action('Save')).toBeVisible()
  await expect(post).not.toContainText('Liked by')
  await select('Daily')
  await expect(page.getByText('One day, two photos.')).toBeVisible()
  await select('Connect')
  await expect(page.getByLabel('Your answer')).toHaveValue('')
  await select('Workouts')
  await expect(notes).toHaveValue('')
  await expect(summary).toHaveCount(0)
})
