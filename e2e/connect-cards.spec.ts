import { expect, test, type Page } from '@playwright/test'

const firstPrompt = 'What’s a tiny part of your day you wish I could have seen?'
const followUp = 'What would you have pointed out to me first?'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openConnect(page: Page) {
  await button(page, 'Switch apps').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click()
}

async function sample(page: Page, date: number) {
  await page.clock.install({ time: new Date(2026, 11, date, 12) })
  await page.route('**/api/album', (route) =>
    route.fulfill({ body: 'null', contentType: 'application/json' }),
  )
  await page.goto('/')
  await openConnect(page)
}

async function switchTo(page: Page, name: string) {
  await button(page, 'Switch profile').click()
  await button(page, name).click()
  await expect(button(page, 'Switch profile')).toHaveText(name)
}

test('in-person cards are available before the new rotation and leave the daily draft alone', async ({
  page,
}) => {
  await sample(page, 20)
  const today = page.getByRole('heading', {
    name: 'What’s a goal you’d love me to ask you about more often?',
  })
  await expect(today).toBeVisible()
  const answer = page.getByLabel('Your answer')
  await answer.fill('Learning to swim')
  await button(page, 'Conversation cards').click()
  const cards = page.getByRole('dialog', { name: 'Conversation cards' })
  await expect(cards.getByText('1 of 140')).toBeVisible()
  await expect(cards.getByRole('heading', { name: firstPrompt })).toBeVisible()
  await expect(cards.getByRole('textbox')).toHaveCount(0)
  await cards.getByText('A follow-up').click()
  await expect(cards.getByText(followUp)).toBeVisible()
  await button(page, 'Next card').click()
  await expect(cards.getByText('2 of 140')).toBeVisible()
  await expect(cards.getByText(followUp)).toHaveCount(0)
  await cards.getByLabel('Topic').selectOption({ label: 'Good news' })
  await expect(cards.getByText('1 of 14')).toBeVisible()
  await expect(cards.getByRole('heading')).toHaveText(
    'What’s a little win you haven’t had a chance to brag about yet?',
  )
  await button(page, 'Previous card').click()
  await expect(cards.getByText('14 of 14')).toBeVisible()
  await button(page, 'Close').click()
  await expect(today).toBeVisible()
  await expect(answer).toHaveValue('Learning to swim')
  await page.reload()
  await openConnect(page)
  await expect(answer).toHaveValue('')
})

test('both profiles keep their new daily prompt through reveal, reload and history', async ({
  page,
}) => {
  await sample(page, 21)
  const question = page.getByRole('heading', { name: firstPrompt })
  const answer = page.getByLabel('Your answer')
  await expect(question).toBeVisible()
  await answer.fill('A sleepy puppy on the train.')
  await button(page, 'Share answer').click()
  await expect(page.getByText('Waiting for Kai')).toBeVisible()
  await expect(page.getByText('A follow-up')).toHaveCount(0)
  await switchTo(page, 'Kai')
  await page.reload()
  await openConnect(page)
  await expect(question).toBeVisible()
  await expect(page.getByText('Answer to reveal Ari’s reply')).toBeVisible()
  await expect(page.getByText('A sleepy puppy on the train.')).toHaveCount(0)
  await answer.fill('Two sparrows sharing a bagel.')
  await button(page, 'Share answer').click()
  await expect(page.getByText('Today’s answers')).toBeVisible()
  await expect(page.getByText('A sleepy puppy on the train.')).toBeVisible()
  await expect(page.getByText(followUp)).toBeHidden()
  await page.getByText('A follow-up').click()
  await expect(page.getByText(followUp)).toBeVisible()
  await switchTo(page, 'Ari')
  await page.reload()
  await openConnect(page)
  await expect(button(page, 'Switch profile')).toHaveText('Ari')
  await expect(question).toBeVisible()
  await expect(page.getByText('Two sparrows sharing a bagel.')).toBeVisible()
  await page.clock.fastForward(86_400_000)
  await expect(page.getByRole('heading', { name: 'Past conversations' })).toBeVisible()
  await expect(answer).toHaveValue('')
  await page.getByText(firstPrompt, { exact: false }).click()
  await expect(page.getByText('A sleepy puppy on the train.')).toBeVisible()
  await expect(page.getByText('Two sparrows sharing a bagel.')).toBeVisible()
})
