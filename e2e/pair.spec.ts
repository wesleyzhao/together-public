import { expect, test, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { SyncBridge } from '../src/social'

const image = 'public/sample/1499856871958-5b9627545d1a.jpg'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const digest = (value: string) => createHash('sha256').update(value).digest('hex')

// Exercise the production browser bundle through Capacitor's iOS JS bridge.
// Only the native endpoints are simulated. Each phone owns its own IndexedDB.
const bridge = readFileSync(
  'node_modules/@capacitor/ios/Capacitor/Capacitor/assets/native-bridge.js',
  'utf8',
)
const bootstrap = `
  window.webkit = { messageHandlers: { bridge: { async postMessage(message) {
    if (message.methodName.endsWith('Listener')) return
    const {callbackId,pluginId,methodName} = message
    const reply = {callbackId,pluginId,methodName,save:false}
    try {
      const data = await window.respond(message)
      window.Capacitor.fromNative({...reply,success:true,data})
    } catch (error) {
      window.Capacitor.fromNative({...reply,success:false,error:{message:error.message}})
    }
  }}}}
  window.Capacitor = {Plugins:{}}
  window.CapacitorNativeConfig = {cookiesEnabled:false,httpEnabled:false}
  window.WEBVIEW_SERVER_URL = location.origin
  ${bridge}
  const plugins = {App:[],Haptics:['impact'],TogetherSync:['sync','hash'],TogetherAppearance:['set'],GooglePhotos:['request']}
  window.Capacitor.PluginHeaders = Object.entries(plugins).map(([name,methods]) => ({
    name, methods:[{name:'addListener'},{name:'removeListener'},...methods.map(name=>({name,rtype:'promise'}))]
  }))
`

// A synthetic shared album with a single photo, using the native parser.
const meta: unknown[] = ['mock-album', 'Ari & Kai']
meta[19] = 'sample'
meta[21] = 1
const photo = [
  'mock-photo',
  ['https://lh3.googleusercontent.com/test', 960, 1152],
  Date.UTC(2025, 5, 27),
]
const album = JSON.stringify([null, [photo], null, meta])

type Sync = Parameters<SyncBridge['sync']>[0]
type NativeCall =
  | { methodName: 'request'; options: { body?: string } }
  | { methodName: 'hash'; options: { values: string[] } }
  | { methodName: 'sync'; options: Sync }
async function connect(page: Page, profile: string, sync: (request: Sync) => unknown) {
  await page.clock.setFixedTime(new Date(2026, 1, 12, 12))
  await page.route('https://lh3.googleusercontent.com/**', (route) => route.fulfill({ path: image }))
  await page.route('**/api/album', (route) => route.abort())
  await page.exposeFunction('respond', ({ methodName, options }: NativeCall) => {
    if (methodName === 'request')
      return { data: options.body ? '' : 'AF_initDataCallback({data:' + album + ',sideChannel:{}})' }
    if (methodName === 'hash') return { digests: options.values.map(digest) }
    if (methodName === 'sync') return sync(options)
    return {}
  })
  await page.addInitScript({ content: bootstrap })
  await page.goto('/')
  await button(page, 'Connect album').click()
  await page.getByLabel('Google Photos album link').fill('https://photos.app.goo.gl/sample')
  await button(page, 'Connect album').click()
  await button(page, profile).click()
  await expect(page.getByRole('article')).toBeVisible()
}

async function open(page: Page, app: string) {
  await button(page, 'Switch apps').click()
  await page.getByRole('dialog').getByRole('button', { name: app, exact: true }).click()
  await expect(page.getByRole('heading', { name: app, exact: true })).toBeVisible()
}

test('two phones queue until pairing and exchange posts after an offline restart', async ({
  page: ari,
  browser,
}) => {
  test.setTimeout(60_000)
  const kai = await browser.newPage()
  const records = new Map<string, string>()
  let paired = false
  let offline = false
  const sync = (request: Sync) => {
    const { room, entries, knownSpaces } = request
    if (room !== digest('album:mock-album')) throw new Error('Unexpected room')
    if (!paired) return { connected: false, waiting: true, entries: [] }
    for (const row of entries) records.set(row.id, row.value)
    return {
      connected: true,
      entries: [...records]
        .filter(([id]) => !knownSpaces?.includes(id))
        .map(([id, value]) => ({ id, value })),
    }
  }
  await connect(ari, 'Ari', sync)
  await button(ari, 'Like').click()
  await open(ari, 'Connect')
  await ari.getByLabel('Your answer').fill('Sunday walks')
  await button(ari, 'Share answer').click()
  await expect(ari.getByText('Waiting for Kai')).toBeVisible()
  await button(ari, 'Sync now').click()
  await expect(ari.getByText('Invitation pending')).toBeVisible()
  expect(records.size).toBe(0)

  paired = true
  await button(ari, 'Sync now').click()
  await expect.poll(() => records.size).toBe(2)
  await connect(kai, 'Kai', (request) => {
    if (offline) throw new Error('Offline')
    return sync(request)
  })
  await expect(kai.getByRole('article')).toContainText('Liked by Ari')
  await open(kai, 'Connect')
  await expect(kai.getByText('Answer to reveal Ari’s reply')).toBeVisible()
  await expect(kai.getByText('Sunday walks')).toHaveCount(0)
  await kai.getByLabel('Your answer').fill('Long breakfasts')
  await button(kai, 'Share answer').click()
  await expect(kai.getByText('Sunday walks')).toBeVisible()
  await expect.poll(() => records.size).toBe(3)
  await button(ari, 'Sync now').click()
  await expect(ari.getByText('Long breakfasts')).toBeVisible()

  await open(ari, 'Daily')
  await ari.getByLabel('Choose from library').setInputFiles(image)
  await button(ari, 'Post photo').click()
  await expect.poll(() => records.size).toBe(4)
  await open(kai, 'Daily')
  await button(kai, 'Sync now').click()
  await expect(kai.getByText('Post to reveal')).toBeVisible()
  await expect(kai.getByAltText('Ari’s daily photo')).toHaveCount(0)
  offline = true
  await kai.getByLabel('Take a photo').setInputFiles(image)
  await button(kai, 'Post photo').click()
  await expect(kai.getByText('Sync paused')).toBeVisible()
  await kai.reload()
  await open(kai, 'Daily')
  await expect(kai.getByText('Today, together')).toBeVisible()
  expect(records.size).toBe(4)
  offline = false
  await button(kai, 'Sync now').click()
  await expect.poll(() => records.size).toBe(5)
  await button(ari, 'Sync now').click()
  await expect(ari.getByAltText('Kai’s daily photo')).toBeVisible()

  await open(ari, 'Workouts')
  await button(ari, 'Complete Dynamic Warm-Up').click()
  await ari.getByLabel('Session notes').fill('Personal note')
  await button(ari, 'Share progress').click()
  await expect.poll(() => records.size).toBe(6)
  await open(kai, 'Workouts')
  await button(kai, 'Sync now').click()
  await expect(kai.getByText('Week 1 · Day 1 · 1 of 35 sets complete')).toBeVisible()
  await expect(kai.getByLabel('Session notes')).toHaveValue('')
  for (const value of records.values()) {
    expect(value).not.toMatch(/mock-photo|mock-album|Personal note|googleusercontent/)
    expect(Buffer.byteLength(value)).toBeLessThanOrEqual(16384)
  }
  await kai.close()
})
