import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// Use Capacitor's production JS bridge and the bundled sample album. Record the
// calls crossing into iOS, including the parameters sent to the real plugin.
const bridge = readFileSync(
  'node_modules/@capacitor/ios/Capacitor/Capacitor/assets/native-bridge.js',
  'utf8',
)
const ios = `
  window.webkit = { messageHandlers: { bridge: { postMessage(message) {
    const { callbackId, pluginId, methodName, options } = message
    if (methodName.endsWith('Listener')) return
    if (pluginId === 'Haptics') {
      const detail = options?.style ?? options?.type
      window.hapticCalls.push(detail ? methodName + ':' + detail : methodName)
    }
    queueMicrotask(() => window.Capacitor.fromNative({
      callbackId, pluginId, methodName, save: false, success: true, data: {}
    }))
  }}}}
  window.Capacitor = {Plugins:{}}
  window.CapacitorNativeConfig = {cookiesEnabled:false, httpEnabled:false}
  window.WEBVIEW_SERVER_URL = location.origin
  ${bridge}
  const plugins = {
    App: [], TogetherAppearance: ['set'],
    Haptics: ['impact', 'notification', 'selectionStart', 'selectionChanged', 'selectionEnd']
  }
  window.Capacitor.PluginHeaders = Object.entries(plugins).map(([name, methods]) => ({
    name, methods: [{name:'addListener'}, {name:'removeListener'}, ...methods.map(name => ({name, rtype:'promise'}))]
  }))
`

type Recorder = typeof window & { hapticCalls: string[] }
const calls = (page: Page) => page.evaluate(() => (window as Recorder).hapticCalls)
const reset = (page: Page) =>
  page.evaluate(() => {
    const log = (window as Recorder).hapticCalls
    log.length = 0
  })

async function launch(page: Page, native = true) {
  await page.route('**/api/album', (route) =>
    route.fulfill({ body: 'null', contentType: 'application/json' }),
  )
  await page.addInitScript({
    content: `
    window.hapticCalls = []
    Object.defineProperty(navigator, 'vibrate', {
      value() { window.hapticCalls.push('vibrate'); return true }
    })
    ${native ? ios : ''}
  `,
  })
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
  expect(await calls(page)).toEqual([])
}

async function open(page: Page, name: string) {
  await button(page, 'Switch apps').click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}

test('pulling across the refresh threshold gives one light impact despite jitter', async ({ page }) => {
  await launch(page)
  const touch = (type: string, dy = 0) =>
    page
      .getByRole('article')
      .first()
      .evaluate(
        (el, { type, dy }) => {
          const event = new Event(type, { bubbles: true, cancelable: true })
          Object.defineProperty(event, 'touches', {
            value: type === 'touchend' ? [] : [{ clientX: 160, clientY: 200 + dy, target: el }],
          })
          el.dispatchEvent(event)
        },
        { type, dy },
      )
  await reset(page)
  await touch('touchstart')
  await touch('touchmove', 93)
  expect(await calls(page)).toEqual([])
  await touch('touchmove', 94)
  await expect.poll(() => calls(page)).toEqual(['impact:LIGHT'])
  for (const dy of [96, 92, 95, 93, 96]) await touch('touchmove', dy)
  await touch('touchend')
  await expect(page.getByText('Refreshing feed…')).toBeHidden()
  expect(await calls(page)).toEqual(['impact:LIGHT'])
})

test('likes have an impact and turning feedback off survives reopening', async ({ page }) => {
  await launch(page)
  const post = page.getByRole('article').first()
  const toggle = (name: string) => post.getByRole('button', { name, exact: true })
  await reset(page)
  await toggle('Like').click()
  await expect.poll(() => calls(page)).toEqual(['impact:MEDIUM'])
  await reset(page)
  await toggle('Unlike').click()
  await expect.poll(() => calls(page)).toEqual(['selectionStart', 'selectionChanged', 'selectionEnd'])

  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  const setting = page.getByRole('switch', { name: 'Haptic feedback' })
  await expect(setting).toBeChecked()
  await setting.click()
  await expect(setting).not.toBeChecked()
  await page.reload()
  await button(page, 'Profile').click()
  await button(page, 'Edit profile').click()
  await expect(setting).not.toBeChecked()
  await button(page, 'Close').click()
  await button(page, 'Home').click()
  await reset(page)
  await toggle('Like').click()
  await expect(toggle('Unlike')).toBeVisible()
  expect(await calls(page)).toEqual([])
})

test('typing is silent, posting an answer and finishing rest each signal success', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 1, 12, 12) })
  await launch(page)
  await open(page, 'Connect')
  await reset(page)
  await page.getByLabel('Your answer').pressSequentially('Sunrise walks')
  expect(await calls(page)).toEqual([])
  await reset(page)
  await button(page, 'Share answer').click()
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await expect.poll(() => calls(page)).toEqual(['notification:SUCCESS'])

  await open(page, 'Workouts')
  await button(page, 'Start rest').click()
  await expect(page.getByRole('timer')).toBeVisible()
  await reset(page)
  await page.clock.fastForward(121_000)
  await expect(page.getByText('Rest over')).toBeVisible()
  await expect.poll(() => calls(page)).toEqual(['notification:SUCCESS'])
})

test('the web preview never falls back to browser vibration', async ({ page }) => {
  await launch(page, false)
  const post = page.getByRole('article').first()
  await reset(page)
  await post.getByRole('button', { name: 'Like', exact: true }).click()
  await expect(post.getByRole('button', { name: 'Unlike' })).toBeVisible()
  // Give a mistakenly lazy-loaded web vibration plugin a chance to run.
  await page.evaluate(() => window.scrollTo(0, 0))
  await open(page, 'Connect')
  await expect(page.getByLabel('Your answer')).toBeVisible()
  expect(await calls(page)).toEqual([])
})

test('storage failure reports an error instead of success and protects unsaved changes from practice', async ({
  page,
}) => {
  await launch(page)
  const full = await page.evaluateHandle(() => {
    const original = Storage.prototype.setItem
    const state = { blocked: true }
    Storage.prototype.setItem = function (key, value) {
      if (state.blocked) throw new DOMException('Full', 'QuotaExceededError')
      original.call(this, key, value)
    }
    return state
  })
  await page.getByRole('article').first().getByRole('button', { name: 'Comment', exact: true }).click()
  await page.getByLabel('Add a comment').fill('Keep this comment')
  await reset(page)
  await button(page, 'Post').click()
  await expect.poll(() => calls(page)).toEqual(['notification:ERROR'])
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('only in memory')
  await button(page, 'Close').click()
  const checkBlocked = async () => {
    await button(page, 'Switch apps').click()
    await expect(button(page, 'Try both profiles')).toBeDisabled()
    await button(page, 'Close').click()
  }
  await checkBlocked()
  await full.evaluate((state) => {
    state.blocked = false
  })
  await page.getByRole('article').first().getByRole('button', { name: 'Save', exact: true }).click()
  await open(page, 'Workouts')
  const notes = page.getByLabel('Session notes')
  await full.evaluate((state) => {
    state.blocked = true
  })
  await notes.fill('Still editing')
  await checkBlocked()
  await expect(notes).toHaveValue('Still editing')
  await full.evaluate((state) => {
    state.blocked = false
  })
  await notes.fill('Saved after retry')
  await open(page, 'Try both profiles')
  await open(page, 'Exit practice')
  await expect(page.getByRole('article').first()).toContainText('Keep this comment')
  await open(page, 'Workouts')
  await expect(notes).toHaveValue('Saved after retry')
})
