import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conversations, questionFor } from '../src/connect/conversations'

test('the same calendar date gives both partners a stable question across DST and year boundaries', () => {
  const start = Date.parse('2026-12-31')
  const prompts = Array.from({ length: 42 }, (_, i) => {
    const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10)
    return questionFor(day).prompt
  })
  assert.equal(new Set(prompts).size, 42)
  assert.equal(questionFor('2027-01-01').prompt, prompts[1])
  assert.notEqual(questionFor('2026-03-08').prompt, questionFor('2026-03-09').prompt)
})

const day = '2026-01-02'
const mine = { space: 'connect', day, author: 0, text: 'This is my answer.' } as const
const theirs = { space: 'connect', day, author: 1, text: 'Their answer.' } as const

test('partner replies stay hidden until both answer, regardless of profile order', () => {
  for (const entry of [mine, theirs]) {
    const partner = entry.author === 1 ? 0 : 1
    const view = conversations([entry], day, partner)
    assert.equal(view.partnerReady, true)
    assert.ok(!JSON.stringify(view).includes(entry.text))
    assert.equal(conversations([entry], day, entry.author).own, entry.text)
    assert.deepEqual(conversations([theirs, mine], day, partner).together, [mine.text, theirs.text])
  }
})

test('past conversations include only completed dates, newest first, without entries from other spaces', () => {
  const older = '2025-12-25'
  const entries = [
    { ...theirs, day: older },
    { ...mine, day: older },
    mine,
    theirs,
    { ...mine, day: '2026-01-03' },
    { ...theirs, day: '2026-01-03', space: 'daily' },
    { ...mine, day: '2026-01-06' },
    { ...theirs, day: '2026-01-06' },
  ]
  assert.deepEqual(
    conversations(entries, '2026-01-04', 0).history.map(([d]) => d),
    [day, older],
  )
  assert.equal(conversations(entries, '2026-01-04', 0).own, undefined)
  assert.equal(conversations(entries, '2026-01-03', 0).partnerReady, false)
})

test('the new edition begins at local midnight and rotates through all ten topics without repeats', () => {
  const first = '2026-12-21'
  const dates = (start: string, count: number) =>
    Array.from({ length: count }, (_, i) =>
      new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10),
    )
  const legacy = dates('2026-11-09', 42).map((date) => questionFor(date))
  const next = dates(first, 140).map((date) => questionFor(date))
  assert.equal(legacy.at(-1)?.prompt, 'What’s a goal you’d love me to ask you about more often?')
  assert.equal(next[0].prompt, 'What’s a tiny part of your day you wish I could have seen?')
  assert.deepEqual(questionFor('2027-05-10'), next[0])
  for (let i = 0; i < next.length; i += 10) {
    assert.equal(new Set(next.slice(i, i + 10).map((c) => c.topic)).size, 10)
  }
  const all = [...legacy, ...next]
  assert.equal(new Set(all.map((c) => c.prompt)).size, 182)
  assert.equal(new Set(all.map((c) => c.followUp)).size, 182)
  for (const { prompt, followUp } of all) {
    assert.match(prompt, /\?$/)
    assert.match(followUp, /\?$/)
    assert.notEqual(followUp, prompt)
  }
})

test('a reply from an older phone keeps its question after the new edition starts', () => {
  const day = '2026-12-21'
  const old = { ...theirs, day }
  const fresh = { ...mine, day, promptVersion: 2 } as const
  assert.equal(conversations([], day, 0).version, 2)
  const pending = conversations([old], day, 0)
  assert.equal(pending.partnerReady, true)
  assert.equal(pending.together, undefined)
  assert.equal(
    questionFor(day, pending.version).prompt,
    'What song belongs in the opening credits of our love story?',
  )
  assert.equal(conversations([old], day, 1).version, 1)
  assert.equal(conversations([fresh], day, 1).version, 2)
  const matched = conversations([{ ...mine, day }, old], day, 0)
  assert.equal(matched.version, 1)
  assert.equal(matched.mixed, undefined)
  for (const viewer of [0, 1] as const) {
    const today = conversations([old, fresh], day, viewer)
    assert.equal(today.version, viewer === 0 ? 2 : 1)
    assert.deepEqual(today.mixed, [2, 1])
    assert.deepEqual(today.together, [mine.text, theirs.text])
    const later = conversations([fresh, old], '2026-12-22', viewer)
    assert.deepEqual(later.history, [[day, { answers: today.together, versions: [2, 1] }]])
  }
})

test('a pending answer can supply its edition without exposing its text across midnight', () => {
  const date = '2026-12-21'
  const next = '2026-12-22'
  const pending = { ...theirs, day: date, promptVersion: 2 } as const
  const mineLater = { ...mine, day: next }
  const unrelated = { ...mine, day: date, space: 'daily' }
  const entries = [unrelated, pending, mineLater]
  const before = conversations(entries, date, 0)
  assert.equal(before.version, 2)
  assert.equal(before.partnerReady, true)
  assert.equal(before.own, '')
  assert.equal(before.together, undefined)
  assert.ok(!JSON.stringify(before).includes(pending.text))
  const after = conversations(entries, next, 0)
  assert.equal(after.version, 1)
  assert.equal(after.partnerReady, false)
  assert.ok(!JSON.stringify(after).includes(pending.text))

  // A late sync completes yesterday without changing today's question or answer.
  const arrived = { ...mine, day: date, text: 'Yesterday', promptVersion: 2 } as const
  const paired = conversations([arrived, ...entries], next, 0)
  assert.deepEqual(paired.history, [[date, { answers: [arrived.text, pending.text], versions: [2, 2] }]])
  assert.equal(paired.own, mineLater.text)
  assert.equal(paired.version, 1)
  assert.equal(paired.together, undefined)
})
