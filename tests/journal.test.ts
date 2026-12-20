import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localDay } from '../src/spaces.ts'
import { openJournal, contribution, type Contribution, type journalStorage } from '../src/journal.ts'
import { openSocial, type SyncBridge } from '../src/social.ts'

type Log = NonNullable<Awaited<ReturnType<ReturnType<typeof journalStorage>['read']>>>
function device(initial: Log = { entries: [], pending: [] }) {
  let log = initial
  return {
    read: async () => structuredClone(log),
    change: async (edit: (log: Log) => Log) => (log = edit(structuredClone(log))),
    clear: () => {
      log = { entries: [], pending: [] }
    },
  }
}
const today = localDay(new Date())
const base: Contribution = {
  space: 'connect',
  author: 0,
  id: 'a'.repeat(64),
  day: today,
  text: 'First date',
  at: 10,
}
const storage = { getItem: () => null, setItem: () => {} }
const phone = async (db: ReturnType<typeof device>, bridge: SyncBridge) => {
  const store = openSocial('private-album', storage, bridge, openJournal(db))
  await store.loadSpaces()
  store.setPosts([{ id: 'private-image' }])
  return store
}

test('two devices exchange contributions after offline restart, without polluting feed or resending images', async () => {
  const rows = new Map<string, string>()
  let online = false
  const bridge: SyncBridge = {
    invite: async () => {},
    sync: async ({ entries, knownSpaces }) => {
      if (!online) throw new Error('offline')
      for (const { id, value } of entries) {
        assert.ok(Buffer.byteLength(value) <= 16384)
        assert.doesNotMatch(value, /private-album|private-image/)
        rows.set(id, value)
      }
      return {
        connected: true,
        entries: [...rows]
          .filter(([id]) => !knownSpaces?.includes(id))
          .map(([id, value]) => ({ id, value })),
      }
    },
  }
  const first = device()
  const left = await phone(first, bridge)
  const right = await phone(device(), bridge)
  const photo = 'data:image/jpeg;base64,/9j/' + 'a'.repeat(14968)
  await left.view(0).publish('daily', today, photo)
  await left.view(0).publish('connect', today, 'On the pier')
  await left.sync()
  assert.equal(left.pending(), 2)
  assert.equal(left.view(0).status, 'offline')
  online = true
  const restarted = await phone(first, bridge)
  await restarted.sync()
  assert.equal(restarted.pending(), 0)
  await right.sync()
  assert.equal(right.view(1).entries.find((e) => e.space === 'daily')?.text, photo)
  await right.view(1).publish('connect', today, 'Paris')
  await right.view(1).publish('workout', today, '1 set')
  await right.view(1).publish('workout', today, '3 sets')
  await right.sync()
  await restarted.sync()
  await restarted.sync()
  assert.equal(rows.size, 4)
  assert.deepEqual(restarted.view(0).entries, right.view(1).entries)
  assert.equal(restarted.view(0).entries.find((e) => e.space === 'workout')?.text, '3 sets')
  assert.equal(restarted.view(0).activity.length, 0)
  assert.equal(restarted.view(0).unread, false)
})

test('a lost acknowledgement can retry the identical payload after another edit or a restart', async () => {
  const db = device()
  const journal = openJournal(db)
  await journal.load()
  const { space, day, text, author, at, id } = base
  await journal.post({ id, space, day, text, author, at })
  const original = { id, value: JSON.stringify({ kind: 'space', space, day, text, author, at }) }
  assert.deepEqual(journal.outbox(), [original])
  await journal.post({ ...base, author: 1, id: 'b'.repeat(64), at: 11 })
  assert.deepEqual(
    journal.outbox().find((e) => e.id === id),
    original,
  )
  const restored = openJournal(db)
  await restored.load()
  assert.deepEqual(restored.outbox(), journal.outbox())
})

test('Connect preserves prompt version 2 through persistence, retry, and delivery to the partner', async () => {
  const db = device()
  const rows = new Map<string, string>()
  const bridge: SyncBridge = {
    async invite() {},
    async sync({ entries }) {
      for (const { id, value } of entries) rows.set(id, value)
      return { connected: true, entries: [...rows].map(([id, value]) => ({ id, value })) }
    },
  }
  const first = await phone(db, bridge)
  const user = first.view(0)
  await user.publish('connect', today, 'Our picnic', 2)
  await assert.rejects(user.publish('workout', today, 'One set', 2))
  assert.equal(first.view(0).entries[0]?.promptVersion, 2)
  user.toggleLike('private-image')
  first.setPosts([{ id: 'replacement' }])
  assert.equal(first.view(0).pending, 2)
  assert.equal(first.view(0).pendingPosts, 1)
  assert.equal(first.view(0).paused, 1)
  assert.equal(first.pending(), 1)
  const restarted = await phone(db, bridge)
  await restarted.sync()
  const saved = (await db.read()).entries[0]!
  assert.equal(JSON.parse(rows.get(saved.id)!).promptVersion, 2)
  const partner = await phone(device(), bridge)
  await partner.sync()
  assert.deepEqual(partner.view(1).entries, [saved])
  assert.equal(partner.view(1).pending, 0)
  for (const version of [1, 3, null, '2']) {
    assert.equal(contribution(base.id, { ...base, promptVersion: version } as Contribution), undefined)
  }
  assert.equal(contribution(base.id, { ...base, space: 'workout', promptVersion: 2 }), undefined)
})

test('a failed journal acknowledgement leaves both the shared post and the like queued', async () => {
  const db = device()
  let blocked = false
  const local = {
    ...db,
    async change(edit: (log: Log) => Log) {
      if (blocked) throw new Error('No space')
      return db.change(edit)
    },
  }
  const requests: Parameters<SyncBridge['sync']>[0][] = []
  const user = await phone(local, {
    async invite() {},
    async sync(request) {
      requests.push(request)
      return { connected: true, entries: [] }
    },
  })
  await user.view(0).publish('connect', today, 'Two coffees', 2)
  user.view(0).toggleLike('private-image')
  blocked = true
  await user.sync()
  assert.equal(user.view(0).status, 'offline')
  assert.equal(user.view(0).pending, 2)
  assert.equal((await db.read()).pending.length, 1)
  blocked = false
  await user.sync()
  assert.deepEqual(requests[1], requests[0])
  assert.equal(user.view(0).pending, 0)
})

test('disconnect drains a journal write already in progress before clearing storage', async () => {
  const db = device()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const store = await phone(
    {
      ...db,
      async change(edit: (log: Log) => Log) {
        await gate
        return db.change(edit)
      },
    },
    {
      async invite() {},
      async sync() {
        return { connected: true, entries: [] }
      },
    },
  )
  const user = store.view(0)
  const posting = user.publish('connect', today, 'Last answer')
  const disconnect = user.disconnect(async () => db.clear())
  await assert.rejects(user.publish('workout', today, 'Late'))
  release()
  await Promise.all([posting, disconnect])
  assert.deepEqual(await db.read(), { entries: [], pending: [] })
})

test('a repeated ID cannot corrupt a journal slot or get queued twice', async () => {
  const invalid = openJournal(device({ entries: [base], pending: [base.id, base.id] }))
  await invalid.load()
  assert.equal(invalid.ready(), false)
  const db = device()
  const journal = openJournal(db)
  await journal.load()
  await journal.post(base)
  const conflicting = { ...base, author: 1 as const, text: 'Different profile' }
  await assert.rejects(journal.post(conflicting))
  await journal.accept([conflicting], new Set())
  await journal.load()
  assert.equal(journal.ready(), true)
  assert.deepEqual(journal.entries(), [base])
  assert.equal(journal.pending(), 1)
})

test('a delayed sync during disconnection cannot restore a shared post', async () => {
  let release!: () => void
  let signal!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const started = new Promise<void>((r) => (signal = r))
  const db = device()
  let calls = 0
  const store = await phone(db, {
    invite: async () => {},
    async sync() {
      calls++
      signal()
      await gate
      return {
        connected: true,
        entries: [{ id: base.id, value: JSON.stringify({ kind: 'space', ...base }) }],
      }
    },
  })
  const syncing = store.sync()
  await started
  await store.view(0).disconnect(async () => {
    db.clear()
    release()
    await syncing
    await store.sync()
  })
  assert.equal(calls, 1)
  assert.equal((await db.read()).entries.length, 0)
})

test('duplicate, stale, oversized and malformed posts never enter the journal', async () => {
  const j = openJournal(device())
  await j.load()
  await j.post(base)
  await assert.rejects(j.post({ ...base, id: 'b'.repeat(64) }))
  await assert.rejects(j.post({ ...base, day: '2001-02-03' }))
  assert.equal(j.entries().length, 1)
  assert.equal(contribution(base.id, { ...base, text: 'x'.repeat(801) }), undefined)
  assert.equal(contribution(base.id, { ...base, day: '2025-02-29' }), undefined)
  assert.equal(
    contribution(base.id, { ...base, space: 'daily', text: 'https://example.org' }),
    undefined,
  )
  assert.equal(
    contribution(base.id, {
      ...base,
      space: 'daily',
      text: 'data:image/jpeg;base64,/9j/' + 'a'.repeat(15000),
    }),
    undefined,
  )
})

test('unreadable storage fails closed and only expected fields can enter the outbox', async () => {
  const bad = openJournal(device({ entries: [] } as unknown as Log))
  await bad.load()
  assert.ok(bad.error())
  assert.equal(bad.ready(), false)
  assert.equal(bad.pending(), 0)
  await assert.rejects(bad.post(base))
  const extra = { ...base, secret: 'private' }
  const j = openJournal(device({ entries: [extra], pending: [base.id] }))
  await j.load()
  assert.doesNotMatch(j.outbox()[0].value, /secret|private/)
})

test('independent offline answers converge by timestamp, updates from either order are idempotent', async () => {
  const other = { ...base, at: 11, id: 'b'.repeat(64), text: 'Second' }
  const j = openJournal(device())
  await j.load()
  await j.post(other)
  await j.accept([base], new Set())
  await j.accept([other, base], new Set())
  assert.deepEqual(j.entries(), [base])
  assert.equal(j.pending(), 0)
})
