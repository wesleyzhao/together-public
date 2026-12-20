import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startClock } from '../src/clock'
import { localDay } from '../src/spaces'

test('resuming after travel switches to the new midnight and keeps only one timer', (t) => {
  const previous = process.env.TZ
  t.after(() => {
    if (previous === undefined) delete process.env.TZ
    else process.env.TZ = previous
  })
  process.env.TZ = 'UTC'
  const start = Date.UTC(2026, 11, 21, 18, 14)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start })
  const updates: number[] = []
  const clock = startClock(
    (now) => updates.push(now),
    () => false,
  )
  t.after(clock.stop)

  // At the same instant in Kathmandu it's 23:59. Both WKWebView and Capacitor
  // can signal a resume without a preceding visibility event.
  process.env.TZ = 'Asia/Kathmandu'
  clock.resume()
  clock.resume()
  assert.equal(localDay(new Date(updates.at(-1)!)), '2026-12-21')
  updates.length = 0
  t.mock.timers.tick(59_999)
  assert.deepEqual(updates, [])
  t.mock.timers.tick(1)
  assert.deepEqual(updates, [start + 60_000])
  assert.equal(localDay(new Date(updates[0])), '2026-12-22')
  // Cross the stale 20:00 UTC timer and reach the new 04:00 local boundary.
  t.mock.timers.tick(14_400_000)
  assert.deepEqual(updates, [start + 60_000, start + 14_460_000])
})

test('the clock pauses while hidden and ignores late native callbacks after unmount', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(2026, 1, 12, 23, 59) })
  let hidden = false
  const updates: number[] = []
  const clock = startClock(
    (now) => updates.push(now),
    () => hidden,
  )
  hidden = true
  clock.resume()
  t.mock.timers.tick(60_000)
  assert.equal(updates.length, 1)
  hidden = false
  clock.resume()
  assert.equal(localDay(new Date(updates.at(-1)!)), '2026-02-13')
  clock.stop()
  clock.resume()
  t.mock.timers.tick(14_400_000)
  assert.equal(updates.length, 2)
})
