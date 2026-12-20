import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apps, type App, type Space } from '../src/catalog'
import { openJournal, practiceJournal, type Contribution } from '../src/journal'
import { localDay } from '../src/spaces'

// Register a test-only module in this isolated test process. No tracker UI or
// activity is added to real accounts, samples or the production app catalog.
test('several changes in one day survive transport, duplicate delivery and offline replay', async (t) => {
  const catalog = apps as App<string>[]
  const space = 'events' as Space
  catalog.push({
    ...apps[0],
    id: space,
    post: { keep: 'all', validate: (text) => (JSON.parse(text).version === 1 ? true : 'unsupported') },
  })
  t.after(() => {
    catalog.pop()
  })
  const origin = practiceJournal()
  const left = openJournal(origin)
  await left.load()
  const day = localDay(new Date())
  const change = (id: string, subject: string, action: string): Contribution => ({
    space,
    day,
    author: 0,
    at: 123,
    id: id.repeat(64),
    text: JSON.stringify({ version: 1, subject, action }),
  })
  const first = change('a', 'lunch', 'schedule')
  const second = change('b', 'hike', 'schedule')
  const third = change('c', 'lunch', 'cancel')
  await left.post(first)
  await left.post(second)
  await left.post(third)
  await assert.rejects(left.post(first))
  await assert.rejects(left.post({ ...first, id: 'd'.repeat(64), text: 'invalid JSON' }))
  await assert.rejects(left.post(change('d', '花'.repeat(6000), 'schedule')))
  await assert.rejects(left.post(change('e', '\\'.repeat(5000), 'schedule')))
  const large = change('e', '花'.repeat(6000), 'schedule')
  const future = { ...first, id: 'f'.repeat(64), text: JSON.stringify({ version: 2 }) }
  const stored = practiceJournal()
  await stored.change(() => ({
    entries: [first, large, future],
    pending: [first.id, large.id, future.id],
  }))
  const downgraded = openJournal(stored)
  await downgraded.load()
  assert.equal(downgraded.deferred(), 2)
  assert.deepEqual(
    downgraded.outbox().map((row) => row.id),
    [first.id],
  )
  await downgraded.accept([], new Set([first.id, large.id, future.id]))
  assert.deepEqual(await stored.read(), {
    entries: [first, large, future],
    pending: [large.id, future.id],
  })

  const wire = left.outbox()
  assert.equal(wire.length, 3)
  const restarted = openJournal(origin)
  await restarted.load()
  assert.deepEqual(restarted.outbox(), wire)
  const right = openJournal(practiceJournal())
  await right.load()
  const received = wire.map(({ id, value }) => ({ ...JSON.parse(value), id }))
  await right.accept([...received.reverse(), first], new Set())
  await right.accept([second, third], new Set())
  assert.deepEqual(right.entries(), [first, second, third])
  await restarted.accept([], new Set([first.id]))
  assert.deepEqual(restarted.outbox(), wire.slice(1))
  assert.equal(right.pending(), 0)
})
