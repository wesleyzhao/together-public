import { test, expect } from '@playwright/test'

test('the local preview never serves a preconfigured album', async ({ request }) => {
  for (const slot of [0, 1]) {
    const result = await request.post('/api/album', { data: { link: '', slot } })
    expect(result.status()).toBe(200)
    expect(result.headers()['cache-control']).toBe('no-store')
    expect(await result.json()).toBeNull()
  }
  const crossSite = await request.post('/api/album', {
    headers: { 'Sec-Fetch-Site': 'cross-site' },
    data: { link: '' },
  })
  expect(crossSite.status()).toBe(403)
})
