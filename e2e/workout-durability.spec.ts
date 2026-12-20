import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { emptyLog, workoutKey } from '../src/workout/storage'
import { makeBackup, readBackup } from '../src/workout/backup'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const profileKey = workoutKey('.sample', 0)

async function open(page: Page, name = 'Workouts') {
  await button(page, 'Switch apps').click()
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click()
}

async function choose(page: Page, json: string) {
  await page.getByLabel('Restore from file').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  })
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/album', (r) => r.fulfill({ json: null }))
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})

test('export has private work from one profile, then restore only after confirmation', async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click()
  const notes = page.getByLabel('Session notes')
  await open(page)
  await click('Switch profile')
  await click('Kai')
  await notes.fill('Other profile')
  await click('Switch profile')
  await click('Ari')
  await click('Squat Jumps')
  await page.getByLabel('Squat Jumps set 1 weight').fill('17.5')
  await click('Complete Squat Jumps set 1')
  await notes.fill('Private workout')
  await click('Share progress')
  await expect(button(page, 'Share progress')).toHaveCount(0)
  await click('Workout backups')
  await expect(page.getByText(/Anyone with the file can read it/)).toBeVisible()
  const download = page.waitForEvent('download')
  await click('Export backup')
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^Together-Workouts-\d{4}-\d{2}-\d{2}\.json$/)
  const json = await readFile(await file.path(), 'utf8')
  const original = readBackup(json)
  expect(original.sessions['full.1.1'].sets['1.0'].weight).toEqual('17.5')
  expect(json).not.toMatch(/Other profile|Kai|Ari|\.sample|sets complete/)
  await click('Close')
  await notes.fill('Newer changes')
  await click('Workout backups')
  await choose(page, json)
  await expect(page.getByText('Replace the workout log for Ari?')).toBeVisible()
  await click('Cancel')
  await click('Close')
  await expect(notes).toHaveValue('Newer changes')
  await click('Workout backups')
  await choose(page, json)
  await click('Replace workout log')
  await expect(page.getByText('Workout log restored for Ari.')).toBeVisible()
  await page.reload()
  await open(page)
  await expect(notes).toHaveValue('Private workout')
  await click('Switch profile')
  await click('Kai')
  await expect(notes).toHaveValue('Other profile')
  await expect(page.getByText(/1 of 35 sets complete/)).toBeVisible()
})

test('invalid or blocked restores preserve both saved data and unsaved edits, then retry', async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click()
  const stored = () => page.evaluate((key) => localStorage.getItem(key), profileKey)
  await open(page)
  const notes = page.getByLabel('Session notes')
  await notes.fill('Saved value')
  const before = await stored()
  expect(before).toContain('Saved value')
  const quota = await page.evaluateHandle((key) => {
    const original = Storage.prototype.setItem
    const state = { full: true }
    Storage.prototype.setItem = function (k, v) {
      if (state.full && k === key) throw new DOMException('Full', 'QuotaExceededError')
      original.call(this, k, v)
    }
    return state
  }, profileKey)
  await notes.fill('Unsaved value')
  await click('Back to Photos')
  await click('Keep editing')
  await click('Switch profile')
  await click('Kai')
  await click('Keep editing')
  await expect(notes).toHaveValue('Unsaved value')
  await click('Workout backups')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('includes your unsaved edits')
  await choose(page, '{"format":"invalid"}')
  await expect(dialog.getByRole('alert')).toContainText('valid Together workout backup')
  await expect(button(page, 'Replace workout log')).toHaveCount(0)
  await choose(page, makeBackup({ ...emptyLog(), week: 2 }))
  await expect(dialog).toContainText('discards your unsaved edits')
  await click('Replace workout log')
  await expect(dialog.getByRole('alert')).toContainText('Your log is unchanged')
  expect(await stored()).toBe(before)
  await click('Close')
  await expect(notes).toHaveValue('Unsaved value')
  await quota.evaluate((s) => {
    s.full = false
  })
  await click('Retry save')
  await expect(button(page, 'Retry save')).toHaveCount(0)
  await page.reload()
  await open(page)
  await expect(notes).toHaveValue('Unsaved value')
})

test('a corrupt local log can be recovered from file and practice never offers export or restore', async ({
  page,
}) => {
  await page.evaluate((key) => localStorage.setItem(key, 'broken'), profileKey)
  await open(page)
  await expect(page.getByText(/Couldn’t open this workout log/)).toBeVisible()
  await button(page, 'Workout backups').click()
  await expect(button(page, 'Export backup')).toHaveCount(0)
  await choose(page, makeBackup({ ...emptyLog(), week: 12 }))
  await button(page, 'Replace workout log').click()
  await expect(page.getByLabel('Week', { exact: true })).toHaveValue('12')
  await open(page, 'Try both profiles')
  await open(page)
  await expect(page.getByLabel('Week', { exact: true })).toHaveValue('1')
  await expect(button(page, 'Workout backups')).toHaveCount(0)
})

test('the iOS file picker receives only a backup and cancellation stays silent', async ({ page }) => {
  const files: { filename: string; json: string }[] = []
  await page.exposeFunction('saveWorkoutFile', (file: { filename: string; json: string }) => {
    files.push(file)
    return { saved: files.length > 1 }
  })
  await page.addInitScript(() => {
    const plugins = { App: [], WorkoutExport: ['save'] }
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
        async nativePromise(plugin: string, method: string, options: unknown) {
          if (plugin === 'WorkoutExport' && method === 'save')
            return Reflect.get(window, 'saveWorkoutFile')(options)
          throw new Error('Unexpected native request')
        },
      },
    })
  })
  await page.reload()
  await open(page)
  await page.getByLabel('Session notes').fill('Private entry')
  await button(page, 'Workout backups').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Choose where to save the backup in Files.')
  const save = button(page, 'Export backup')
  await save.click()
  await expect.poll(() => files.length).toBe(1)
  await expect(save).toBeEnabled()
  await expect(dialog.getByRole('status')).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await save.click()
  await expect(dialog.getByRole('status')).toHaveText('Export complete.')
  expect(files).toHaveLength(2)
  expect(Object.keys(files[0]).sort()).toEqual(['filename', 'json'])
  expect(readBackup(files[0].json).sessions['full.1.1'].note).toBe('Private entry')
  expect(files[0].json).not.toMatch(/Ari|Kai|\.sample/)
})
