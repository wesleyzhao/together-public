import assert from 'node:assert/strict'
import { test } from 'node:test'
import { captureDate, makePosts, makeStories, openingPost } from '../src/feed'
import type { Photo } from '../src/model'

const hour = 3_600_000
const now = new Date(2026, 1, 3, 9).getTime()
const start = Date.UTC(2024, 0, 1, 12)

function photo(id: string, takenAt: number, overrides: Partial<Photo> = {}): Photo {
  return { id, takenAt, offset: 0, url: '', width: 600, height: 800, ...overrides }
}

const album = Array.from({ length: 90 }, (_, i) =>
  photo(String(i), Date.UTC(2023, Math.floor(i / 5), 5 + (i % 5))),
)

test('capture date follows the camera across midnight, including half-hour offsets', () => {
  const shot = photo('a', Date.UTC(2024, 3, 4, 18, 40), { offset: 5.5 * hour })
  assert.equal(captureDate(shot).toISOString(), '2024-04-05T00:10:00.000Z')
})

test('an empty album returns empty feeds and stories', () => {
  assert.deepEqual(makePosts([], 'mix', now, 0), [])
  assert.deepEqual(makeStories([], now), [])
})

test('carousels group adjacent captures and keep their identity as places load', () => {
  const shots = [
    photo('a', start, { place: 'Rome' }),
    photo('b', start + 1_000, { place: 'Rome' }),
    photo('c', start + 2_000, { place: 'Milan' }),
    photo('d', start + 3 * hour),
    photo('e', start + 11.9 * hour),
    photo('f', start + 12 * hour),
  ]
  const posts = makePosts([...shots].reverse(), 'oldest', now, 0)
  assert.deepEqual(
    posts.map((p) => p.photos.map((s) => s.id)),
    [['a', 'b', 'c'], ['d'], ['e'], ['f']],
  )
  const beforePlaces = shots.map((s) => photo(s.id, s.takenAt))
  assert.deepEqual(
    makePosts(beforePlaces, 'oldest', now, 0).map((p) => p.id),
    posts.map((p) => p.id),
  )
  assert.deepEqual(makePosts(shots, 'latest', now, 0), [...posts].reverse())
  assert.deepEqual(makePosts(shots, 'oldest', now + hour * 8, 4), posts)
})

test('same-second bursts have stable post identities, manageable size and no lost photos', () => {
  const shots = Array.from({ length: 31 }, (_, i) => photo(String(i), start))
  const posts = makePosts(shots, 'oldest', now, 0)
  assert.ok(posts.every((p) => p.photos.length > 0 && p.photos.length <= 6))
  assert.deepEqual(posts.flatMap((p) => p.photos.map((s) => s.id)).sort(), shots.map((s) => s.id).sort())
  assert.deepEqual(makePosts([...shots].reverse(), 'oldest', now, 0), posts)
  const withNew = makePosts([...shots, photo('new', start + 100)], 'oldest', now, 0)
  assert.deepEqual(
    withNew.slice(0, posts.length).map((p) => p.id),
    posts.map((p) => p.id),
  )
})

test('mix includes all posts, rotates when requested and throughout the day, and blends fresh additions with older photos', () => {
  const shots = album.map((shot, i) => (i < 18 ? { ...shot, addedAt: now - hour } : shot))
  const posts = makePosts(shots, 'mix', now, 0)
  assert.deepEqual(posts, makePosts([...shots].reverse(), 'mix', now + hour, 0))
  assert.notEqual(posts[0].id, makePosts(shots, 'mix', now, 1)[0].id)
  assert.notEqual(posts[0].id, makePosts(shots, 'mix', now + 4 * hour, 0)[0].id)
  assert.notDeepEqual(posts.slice(0, 8), makePosts(shots, 'mix', now + 24 * hour, 0).slice(0, 8))
  assert.ok(posts.slice(0, 3).some((p) => p.photos[0].addedAt))
  assert.ok(posts.slice(0, 3).some((p) => !p.photos[0].addedAt))
  assert.deepEqual(
    posts.map((p) => p.id).sort(),
    makePosts(shots, 'latest', now, 0)
      .map((p) => p.id)
      .sort(),
  )
})

test('stories honor the captured local anniversary and rotate at the viewer’s local midnight', () => {
  const anniversary = photo('anniversary', Date.UTC(2025, 1, 2, 20), { offset: 8 * hour })
  const shots = [...album, anniversary]
  const stories = makeStories(shots, now)
  assert.equal(stories[0].title, 'On this day')
  assert.deepEqual(stories[0].photos, [anniversary])
  assert.ok(stories.length >= 7 && stories.length <= 9)
  assert.equal(new Set(stories.map((s) => s.title)).size, stories.length)
  const ids = stories.flatMap((s) => s.photos.map((p) => p.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(stories.every((s) => s.photos.length > 0 && s.photos.length <= 5))
  assert.deepEqual(makeStories([...shots].reverse(), new Date(2026, 1, 3, 23, 59).getTime()), stories)
  const tomorrow = makeStories(shots, new Date(2026, 1, 4, 0, 0).getTime())
  assert.ok(tomorrow.every((s) => s.title !== 'On this day' && !stories.some((t) => t.id === s.id)))
  assert.notDeepEqual(
    tomorrow.map((s) => s.photos),
    stories.map((s) => s.photos),
  )
})

test('small albums still get stories by day and actual place when available', () => {
  const shots = Array.from({ length: 8 }, (_, i) => photo(String(i), start + i * hour * 24))
  shots[0].place = 'Vienna'
  const stories = makeStories(shots, now)
  assert.equal(stories.length, 8)
  assert.ok(stories.some((s) => s.title === 'Vienna'))
  assert.deepEqual(makeStories([shots[0]], now)[0].photos, [shots[0]])
})

test('city stories come first and contain only matches for the short city label', () => {
  const shots = [
    photo('a', start, { place: 'Rome, Metropolitan City of Rome Capital, Italy' }),
    photo('b', start + hour, { place: 'Rome, Italy' }),
    photo('c', start + hour * 2, { place: 'New York, NY' }),
    ...album,
  ]
  const stories = makeStories(shots, now)
  assert.deepEqual(
    stories
      .slice(0, 2)
      .map((s) => s.title)
      .sort(),
    ['New York', 'Rome'],
  )
  assert.deepEqual(
    stories.find((s) => s.title === 'Rome')?.photos.map((p) => p.id),
    ['a', 'b'],
  )
  assert.equal(stories.length, 8)
})

test('eight distinct cities fill the story row ahead of date groups', () => {
  const cities = ['Oslo', 'Lima', 'Rome', 'Kyoto', 'Hanoi', 'Paris', 'Seoul', 'London']
  const shots = cities.map((city) => photo(city, start, { place: city + ', Region' }))
  const stories = makeStories([...shots, ...album], now)
  assert.deepEqual(stories.map((s) => s.title).sort(), cities.sort())
})

test('one outing gets one short story even with a burst of similar shots', () => {
  const shots = Array.from({ length: 18 }, (_, i) =>
    photo(String(i), start + i * 1000, { place: 'Oslo, Norway' }),
  )
  const stories = makeStories(shots, now)
  assert.equal(stories.length, 1)
  assert.equal(stories[0].title, 'Oslo')
  assert.equal(stories[0].photos.length, 5)
  assert.equal(new Set(stories[0].photos.map((p) => p.id)).size, 5)
})

test('a small feed shows every post at the top before repeating', () => {
  for (let count = 1; count <= 10; count++) {
    const shots = album.slice(0, count)
    const leads = shots.map((_, i) => makePosts(shots, 'mix', now, i)[0].id)
    const timedLeads = shots.map((_, i) => makePosts(shots, 'mix', now + i * hour * 4, 0)[0].id)
    assert.equal(new Set(leads).size, count)
    assert.equal(new Set(timedLeads).size, count)
  }
})

test('a longer trip in one city can surface a different story for each day', () => {
  const shots = Array.from({ length: 8 }, (_, i) =>
    photo(String(i), start + i * hour * 24, { place: 'Paris' }),
  )
  const stories = makeStories(shots, now)
  assert.equal(stories.length, 8)
  assert.equal(new Set(stories.map((s) => s.title)).size, 8)
})

test('a portrait and a landscape stay in separate posts so neither needs a severe crop', () => {
  const portrait = photo('portrait', start)
  const landscape = photo('landscape', start + 1_000, { width: 800, height: 600 })
  const posts = makePosts([portrait, landscape], 'oldest', now, 0)
  assert.deepEqual(
    posts.map((p) => p.photos),
    [[portrait], [landscape]],
  )
})

test('the first visit can lead with an evening portrait series before the first shuffle', () => {
  const series = Array.from({ length: 5 }, (_, i) =>
    photo('evening' + i, start + 6 * hour + i * 1000, { place: 'Florence, Italy' }),
  )
  const posts = makePosts([...album, ...series], 'mix', now, 0)
  assert.equal(openingPost(posts).id, 'evening0')
  assert.equal(openingPost(posts.slice(0, 3)), posts[0])
})

test('stories prefer camera photos when an anniversary also has narrow screenshots', () => {
  const series = [
    photo('screenshot', Date.UTC(2024, 1, 3), { width: 1170, height: 2532 }),
    photo('portrait', Date.UTC(2025, 1, 3), { width: 3024, height: 4032 }),
  ]
  const stories = makeStories(series, now)
  assert.equal(stories[0].title, 'On this day')
  assert.equal(stories[0].photos[0].id, 'portrait')
  assert.equal(makePosts(series, 'latest', now, 0).length, 2)
})
