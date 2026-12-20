import { expect, test, type Page } from '@playwright/test'
import type { plugin } from '../src/social'

type Result = Awaited<ReturnType<typeof plugin.checkSharing>>
type Request = Parameters<typeof plugin.checkSharing>[0]
const checkID = '21bb5df2-9428-4ee7-82ce-5c73ef2acc7e'
const check = 'Test iCloud sharing'
const privatePass = 'Five test posts read back from iCloud'
const sharedPass = 'All five replies reached the original account'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tap = (page: Page, name: string) => button(page, name).click()

// Record every call to TogetherSync, including any accidental use of the real album APIs.
async function samplePhone(page: Page, ...responses: (Result | Error)[]) {
  const calls: unknown[] = []
  await page.exposeFunction('testSync', (method: string, options: Request) => {
    if (method !== 'checkSharing') {
      calls.push({ method, options })
      throw new Error('Unexpected TogetherSync call: ' + method)
    }
    calls.push(options)
    const next = responses.shift()
    if (!next) throw new Error('Unexpected sharing check')
    if (next instanceof Error) throw next
    return next
  })
  await page.addInitScript(() => {
    const plugins = { App: [], TogetherSync: ['checkSharing', 'invite', 'sync', 'hash', 'resetBinding'] }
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
        nativePromise(plugin: string, method: string, options: unknown) {
          if (plugin === 'TogetherSync') return Reflect.get(window, 'testSync')(method, options)
          return {}
        },
      },
    })
  })
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
  return calls
}

async function settings(page: Page) {
  await tap(page, 'Profile')
  await tap(page, 'Edit profile')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
}

test('the native sample checks private readback and partner replies separately and deletes only on consent', async ({
  page,
}) => {
  const calls = await samplePhone(
    page,
    { state: 'none' },
    { state: 'local', checkID },
    { state: 'waiting', checkID },
    { state: 'shared', checkID },
    { state: 'received', checkID },
    { state: 'none' },
  )
  const post = page.getByRole('article').first()
  await post.getByRole('button', { name: 'Like', exact: true }).click()
  await settings(page)
  expect(calls).toEqual([])
  await tap(page, check)
  await expect(page.getByText(/No invitation is sent/)).toBeVisible()
  expect(calls).toEqual([{ action: 'inspect' }])
  await tap(page, 'Run private check')
  await expect(page.getByText(privatePass)).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  expect(calls).toEqual([{ action: 'inspect' }, { action: 'start' }])
  await expect(page.getByText(/To check persistence/)).toBeVisible()
  await page.getByText('Test a second Apple Account').click()
  await tap(page, 'Open test invitation')
  await expect(page.getByText('Waiting for your second account to join')).toBeVisible()
  await expect(button(page, 'Manage test invitation')).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  await tap(page, 'Refresh results')
  await expect(page.getByText('Joined. Waiting for the test replies.')).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  await tap(page, 'Refresh results')
  await expect(page.getByText(sharedPass)).toBeVisible()
  await tap(page, 'Delete test data')
  await expect(page.getByText(/Delete only these test posts/)).toBeVisible()
  await tap(page, 'Cancel')
  await tap(page, 'Delete test data')
  expect(calls).toHaveLength(5)
  await tap(page, 'Delete test now')
  await expect(button(page, 'Run private check')).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  expect(calls).toEqual([
    { action: 'inspect' },
    { action: 'start' },
    { action: 'invite', checkID },
    { action: 'inspect', checkID },
    { action: 'inspect', checkID },
    { action: 'remove', checkID },
  ])
  await tap(page, 'Close')
  await tap(page, 'Home')
  await expect(post.getByRole('button', { name: 'Unlike', exact: true })).toBeVisible()
})

test('a reply from another device on the same account cannot certify partner sharing', async ({
  page,
}) => {
  const calls = await samplePhone(
    page,
    { state: 'local', checkID, canReply: true },
    { state: 'local', checkID, sameAccountReply: true },
  )
  await settings(page)
  await tap(page, check)
  await tap(page, 'Reply on this device')
  await expect(page.getByText(/A reply was saved under this Apple account/)).toBeVisible()
  await expect(button(page, 'Reply on this device')).toHaveCount(0)
  await expect(page.getByText(privatePass)).toBeVisible()
  await expect(page.getByText('Requires a private test invitation')).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  expect(calls).toEqual([{ action: 'inspect' }, { action: 'reply', checkID }])
})

test('a failed refresh and an incomplete test both clear prior success', async ({ page }) => {
  const calls = await samplePhone(
    page,
    { state: 'received', checkID },
    new Error('iCloud unavailable'),
    { state: 'unverified', checkID },
  )
  await settings(page)
  await tap(page, check)
  await expect(page.getByText(sharedPass)).toBeVisible()
  for (const message of ['iCloud unavailable', 'The test is incomplete']) {
    await tap(page, 'Refresh results')
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText(message)
    await expect(page.getByText(privatePass)).toHaveCount(0)
    await expect(page.getByText(sharedPass)).toHaveCount(0)
    await expect(button(page, 'Open test invitation')).toHaveCount(0)
  }
  expect(calls).toEqual([
    { action: 'inspect' },
    { action: 'inspect', checkID },
    { action: 'inspect', checkID },
  ])
})

test('practice has no cloud check even on iOS', async ({ page }) => {
  const calls = await samplePhone(page)
  await tap(page, 'Switch apps')
  await tap(page, 'Try both profiles')
  await expect(button(page, 'Switch profile')).toBeVisible()
  await settings(page)
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible()
  await expect(button(page, check)).toHaveCount(0)
  expect(calls).toEqual([])
})

test('the web preview has no cloud check', async ({ page }) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await settings(page)
  await expect(button(page, 'Reset sample')).toBeVisible()
  await expect(button(page, check)).toHaveCount(0)
})

test('reopening checks the original private posts without triggering a share', async ({ page }) => {
  const calls = await samplePhone(
    page,
    { state: 'none' },
    { state: 'local', checkID },
    { state: 'local', checkID, reopened: true },
  )
  await settings(page)
  await tap(page, check)
  await tap(page, 'Run private check')
  await expect(page.getByText(/To check persistence/)).toBeVisible()
  await page.reload()
  await settings(page)
  await tap(page, check)
  await expect(page.getByText(/Verified again after reopening/)).toBeVisible()
  await expect(page.getByText(sharedPass)).toHaveCount(0)
  expect(calls).toEqual([{ action: 'inspect' }, { action: 'start' }, { action: 'inspect' }])
})
