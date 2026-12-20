import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reconcileLayout } from '../src/appLayout'
import { spaceProps } from '../src/spaces'
import { sampleLibrary } from '../src/sample'
import type { Social } from '../src/social'

const catalog = [
  { id: 'daily', defaultIncluded: true },
  { id: 'connect', defaultIncluded: true },
  { id: 'future', defaultIncluded: false },
] as const

test('catalog updates retain custom positions without adding opt-in apps to the switcher', () => {
  const saved = JSON.stringify([
    { id: 'retired', enabled: true },
    { id: 'connect', enabled: false },
    { id: 'connect', enabled: true },
    { id: 'daily', enabled: 'no' },
  ])
  assert.deepEqual(reconcileLayout(catalog, saved, null), [
    { id: 'connect', enabled: false },
    { id: 'daily', enabled: true },
    { id: 'future', enabled: false },
  ])
  assert.deepEqual(
    reconcileLayout(catalog, '{', 'daily').map((app) => app.enabled),
    [false, true, false],
  )
  assert.throws(() => reconcileLayout([...catalog, catalog[1]], null, null))
  assert.throws(() => reconcileLayout([{ id: 'photos', defaultIncluded: true }], null, null))
})

test('a module receives scoped entries, cannot mutate the journal, and posts as itself', async () => {
  const library = sampleLibrary()
  const day = '2026-12-20'
  const sent: unknown[] = []
  const social = {
    entries: [
      { space: 'daily', text: 'private' },
      { space: 'connect', text: 'answer' },
    ],
    publish: async (...args: unknown[]) => {
      sent.push(args)
    },
  } as unknown as Social
  const props = spaceProps('connect', library, social, day)
  assert.deepEqual(Object.keys(props.library.album), ['id'])
  assert.equal('sources' in props.library, false)
  assert.deepEqual(
    props.social.entries.map((e) => e.text),
    ['answer'],
  )
  props.social.entries[0]!.text = 'changed'
  assert.equal(social.entries[1]!.text, 'answer')
  await props.social.publish(day, 'hello')
  assert.deepEqual(sent, [['connect', day, 'hello']])
})
