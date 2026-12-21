import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crop, dailyPairs } from '../src/daily/photos'

const day = '2026-01-01'
const shot = (day: string, author: 0 | 1) => ({
  day,
  author,
  space: 'daily',
  text: 'sample',
  at: Date.UTC(2026, 0, 1),
})

test('Daily pairs by written day and profile regardless of arrival time and other spaces', () => {
  const entries = [
    shot('2025-08-01', 0),
    shot('2025-12-31', 1),
    shot(day, 1),
    shot('2026-01-02', 0),
    shot('2025-12-31', 0),
    { ...shot(day, 0), space: 'connect' },
    shot('2025-07-01', 0),
    shot('2025-07-01', 1),
    shot('2026-01-02', 1),
  ]
  const { today, history } = dailyPairs(entries, day)
  assert.equal(today[0], undefined)
  assert.equal(today[1], entries[2])
  assert.deepEqual(history, [
    ['2025-12-31', [entries[4], entries[1]]],
    ['2025-07-01', [entries[6], entries[7]]],
  ])
  entries.push(shot(day, 0))
  assert.deepEqual(dailyPairs(entries, day).today, [entries[9], entries[2]])
  assert.deepEqual(dailyPairs(entries, '2026-01-02').history[0], [day, [entries[9], entries[2]]])
})

test('photo preview frames the center of landscape, tall and portrait shots without distortion', () => {
  assert.deepEqual(crop(1200, 800), { x: 300, y: 0, w: 600, h: 800 })
  assert.deepEqual(crop(300, 800), { x: 0, y: 200, w: 300, h: 400 })
  assert.deepEqual(crop(300, 400), { x: 0, y: 0, w: 300, h: 400 })
})

test('a repeated photo from one profile never completes a pair by itself', () => {
  const first = shot(day, 1)
  const nextDay = '2026-01-02'
  const entries = [first, shot(nextDay, 0), first]
  assert.deepEqual(dailyPairs(entries, nextDay).history, [])
  const second = shot(day, 0)
  const pairs = dailyPairs([...entries, second], nextDay)
  assert.deepEqual(pairs.history, [[day, [second, first]]])
  assert.equal(pairs.today[0], entries[1])
  assert.equal(pairs.today[1], undefined)
})
