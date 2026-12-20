import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function expectApps(page: Page, ...names: string[]) {
  const apps = page.getByRole('dialog').getByRole('button', {
    name: /^(Photos|Daily|Connect|Workouts)$/,
  })
  await expect(apps).toHaveCount(names.length + 1)
  await expect(apps.first()).toHaveAccessibleName('Photos')
  for (const [index, name] of names.entries()) {
    await expect(apps.nth(index + 1)).toHaveAccessibleName(name)
  }
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/album', (route) => route.fulfill({ json: null }))
  await page.goto('/')
  await expect(page.getByText('Sample feed', { exact: true })).toBeVisible()
})

test('Photos stays first and re-adding a hidden app restores its custom position', async ({ page }) => {
  const click = (name: string) => button(page, name).click()
  await click('Switch apps')
  await expectApps(page, 'Daily', 'Connect', 'Workouts')
  await click('Edit apps')
  await expect(button(page, 'Move Workouts down')).toBeDisabled()
  await click('Move Workouts up')
  await click('Move Workouts up')
  await expect(button(page, 'Move Workouts up')).toBeDisabled()
  await click('Done')
  await expectApps(page, 'Workouts', 'Daily', 'Connect')
  await click('Edit apps')
  await click('Daily')
  await click('Done')
  await expectApps(page, 'Workouts', 'Connect')

  await page.reload()
  await click('Switch apps')
  await expectApps(page, 'Workouts', 'Connect')
  await click('Edit apps')
  await click('Daily')
  await click('Done')
  await expectApps(page, 'Workouts', 'Daily', 'Connect')
  await click('Daily')
  await expect(page.getByLabel('Choose from library')).toHaveCount(1)
})

test('upgrading hidden apps and reordering the list only affects the current profile', async ({
  page,
}) => {
  const click = (name: string) => button(page, name).click()
  await page.evaluate(() => localStorage.setItem('together.hidden..sample.0', 'daily'))
  await page.reload()
  await click('Switch apps')
  await expectApps(page, 'Connect', 'Workouts')
  await click('Edit apps')
  await click('Move Connect down')
  await click('Done')
  await expectApps(page, 'Workouts', 'Connect')

  await click('Connect')
  await click('Switch profile')
  await click('Kai')
  await expect(button(page, 'Switch profile')).toHaveText('Kai')
  await click('Switch apps')
  await expectApps(page, 'Daily', 'Connect', 'Workouts')
  await click('Connect')
  await click('Switch profile')
  await click('Ari')
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await click('Switch apps')
  await expectApps(page, 'Workouts', 'Connect')
})

test('dragging apps changes order only on drop and persists across reloads', async ({ page }) => {
  const click = (name: string) => button(page, name).click()
  await click('Switch apps')
  await click('Edit apps')
  const handles = page.locator('.move-handle')
  // Compare the canceled drag with the resting position, never with a frame
  // of the dialog's entrance animation on a slower renderer.
  await page.getByRole('dialog').evaluate(async (dialog) => {
    await Promise.all(dialog.getAnimations().map((animation) => animation.finished))
  })
  const start = await handles.last().boundingBox()
  const end = await handles.first().boundingBox()
  const lift = async () => {
    await page.mouse.move(start!.x + 18, start!.y + 18)
    await page.mouse.down()
    await page.mouse.move(end!.x + 18, end!.y + 18, { steps: 8 })
    await expect(page.locator('[data-lifted]')).toContainText('Workouts')
  }
  await handles.last().evaluate((el) => {
    el.addEventListener(
      'gotpointercapture',
      (e) => el.setAttribute('data-pointer', String((e as PointerEvent).pointerId)),
      { once: true },
    )
  })
  await lift()
  await handles.last().evaluate((el) =>
    el.dispatchEvent(
      new PointerEvent('pointercancel', {
        pointerId: Number(el.getAttribute('data-pointer')),
        bubbles: true,
      }),
    ),
  )
  await page.mouse.up()
  await expect(page.locator('.app-row').first()).toContainText('Daily')
  // Let the canceled row settle back into its original position.
  await expect.poll(async () => (await handles.last().boundingBox())?.y).toBeCloseTo(start!.y, 0)
  await lift()
  await page.mouse.up()
  await expect(page.getByText('Workouts moved to position 1 of 3.')).toHaveCount(1)
  await click('Done')
  await expectApps(page, 'Workouts', 'Daily', 'Connect')
  await page.reload()
  await click('Switch apps')
  await expectApps(page, 'Workouts', 'Daily', 'Connect')
})
