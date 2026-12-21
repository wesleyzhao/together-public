import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openConnect(page: Page, profile: string) {
  await button(page, 'Switch apps').click()
  await button(page, 'Connect').click()
  await expect(button(page, 'Switch profile')).toHaveText(profile)
  await expect(page.getByLabel('Your answer')).toBeVisible()
}

async function switchToKai(page: Page) {
  const gate = await page.evaluateHandle(() => {
    const state = { pending: false, decision: 'hold' }
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const request = put.call(this, value, key)
      if (key !== 'together.library.1' || value.viewer !== 1) return request
      IDBObjectStore.prototype.put = put
      // A successful put is still reversible. Queue reads until the test lets
      // this transaction commit or aborts it from an active request callback.
      const hold = () => {
        state.pending = true
        if (state.decision === 'abort') this.transaction.abort()
        else if (state.decision === 'hold') this.get(key).onsuccess = hold
      }
      request.addEventListener('success', hold)
      return request
    }
    return state
  })
  await button(page, 'Switch profile').click()
  await button(page, 'Kai').click()
  await expect.poll(() => gate.evaluate((state) => state.pending)).toBe(true)
  // The current profile is inert while saving, so inspect the mounted label directly.
  await expect(page.locator('button.space-person')).toHaveText('Ari')
  return gate
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await openConnect(page, 'Ari')
})

test('the new profile appears only after its transaction commits and survives reload', async ({
  page,
}) => {
  const gate = await switchToKai(page)
  await gate.evaluate((state) => {
    state.decision = 'commit'
  })
  await expect(button(page, 'Switch profile')).toHaveText('Kai')
  await page.reload()
  await openConnect(page, 'Kai')
})

test('an aborted profile write keeps the previous profile and its draft', async ({ page }) => {
  const answer = page.getByLabel('Your answer')
  await answer.fill('A walk before breakfast')
  const gate = await switchToKai(page)
  await gate.evaluate((state) => {
    state.decision = 'abort'
  })
  const dialog = page.getByRole('dialog', { name: 'Couldn’t save profile' })
  await dialog.getByRole('button', { name: 'OK', exact: true }).click()
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await expect(answer).toHaveValue('A walk before breakfast')
  await page.reload()
  await openConnect(page, 'Ari')
})
