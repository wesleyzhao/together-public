import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makePosts } from '../src/feed.ts'
import { openSocial, type SyncBridge } from '../src/social.ts'

function memory() {
  const map = new Map<string, string>()
  return {
    getItem: (id: string) => map.get(id) ?? null,
    setItem: (id: string, value: string) => {
      map.set(id, value)
    },
  }
}

test('on one device, profiles share reactions but have separate bookmarks and story history', () => {
  const storage = memory()
  const album = openSocial('album', storage)
  const first = album.view(0)
  first.toggleLike('post')
  first.toggleSave('post')
  first.markSeen('story')
  first.addComment('post', '  hello  ')
  first.addComment('post', ' ')
  const second = album.view(1)
  assert.deepEqual(second.likes('post'), [0])
  assert.equal(second.saved('post'), false)
  assert.equal(second.seen('story'), false)
  assert.deepEqual(
    second.comments('post').map((c) => c.text),
    ['hello'],
  )
  const id = second.comments('post')[0]!.id
  second.deleteComment('post', id)
  second.toggleLike('post')

  const reloaded = openSocial('album', storage)
  assert.deepEqual(reloaded.view(0).likes('post').sort(), [0, 1])
  assert.equal(reloaded.view(0).saved('post'), true)
  assert.equal(reloaded.view(0).seen('story'), true)
  assert.deepEqual(
    reloaded.view(0).activity.map((a) => a.text ?? 'like'),
    ['like', 'hello', 'like'],
  )
  reloaded.view(0).deleteComment('post', id)
  reloaded.view(0).toggleLike('post')
  reloaded.view(0).toggleSave('post')
  assert.equal(reloaded.view(0).saved('post'), false)
  assert.deepEqual(reloaded.view(1).comments('post'), [])
  assert.deepEqual(
    reloaded.view(1).activity.map((a) => a.author),
    [1],
  )
  assert.deepEqual(openSocial('other', storage).view(1).activity, [])
})

test('a pending invitation keeps posts queued through cancellation, restart and a new invitation', async () => {
  let state: 'waiting' | 'local' | 'connected' = 'waiting'
  const uploaded = new Set<string>()
  const storage = memory()
  const bridge: SyncBridge = {
    async invite() {},
    async sync({ entries }) {
      if (state !== 'connected') return { connected: false, waiting: state === 'waiting', entries: [] }
      for (const entry of entries) uploaded.add(entry.id)
      return { connected: true, entries }
    },
  }
  const start = () => {
    const store = openSocial('album', storage, bridge)
    store.setPosts([{ id: 'post' }])
    return store
  }
  const owner = start()
  owner.view(0).addComment('post', 'Waiting for you.')
  await owner.sync()
  assert.equal(owner.view(0).status, 'waiting')
  assert.equal(owner.pending(), 1)
  state = 'local'
  await owner.sync()
  assert.equal(owner.view(0).status, 'local')
  const reopened = start()
  state = 'waiting'
  await reopened.sync()
  assert.equal(reopened.view(0).status, 'waiting')
  assert.equal(reopened.pending(), 1)
  assert.equal(uploaded.size, 0)
  state = 'connected'
  await reopened.sync()
  await reopened.sync()
  assert.equal(reopened.view(0).status, 'connected')
  assert.equal(reopened.pending(), 0)
  assert.equal(uploaded.size, 1)
})

test('storage failure is visible and does not prevent in-memory activity', () => {
  const blocked = () => {
    throw new Error('private error detail')
  }
  const album = openSocial('album', { getItem: blocked, setItem: blocked })
  album.view(1).toggleLike('post')
  assert.deepEqual(album.view(1).likes('post'), [1])
  assert.ok(album.view(1).error)
  assert.doesNotMatch(album.view(1).error!, /private error detail/)
})

const post = { id: 'private-post' }

test('unreadable activity cannot be overwritten or sent by a local edit, reload, or sync', async () => {
  const storage = memory()
  const source = openSocial('album', storage)
  source.view(0).toggleLike(post.id)
  const raw = storage.getItem(source.storageKey)!
  const data = JSON.parse(raw)
  let calls = 0
  const bridge: SyncBridge = {
    async invite() {
      calls++
    },
    async sync() {
      calls++
      return { connected: true, entries: [] }
    },
  }
  for (const invalid of [
    '',
    '{',
    'null',
    JSON.stringify({ ...data, pending: ['unknown'] }),
    JSON.stringify({ ...data, pending: [...data.pending, ...data.pending] }),
    JSON.stringify({ ...data, events: [...data.events, ...data.events] }),
    JSON.stringify({ ...data, activityReadAt: 'bad' }),
  ]) {
    storage.setItem(source.storageKey, invalid)
    const album = openSocial('album', storage, bridge)
    album.setPosts([post])
    const user = album.view(0)
    assert.equal(user.unsaved, true)
    user.toggleSave(post.id)
    assert.equal(user.addComment(post.id, 'In memory only'), false)
    await user.invite()
    await user.sync()
    assert.equal(storage.getItem(source.storageKey), invalid)
    assert.equal(calls, 0)
  }
  storage.setItem(source.storageKey, raw)
  source.reload()
  storage.setItem(source.storageKey, '{')
  source.reload()
  assert.deepEqual(source.view(1).likes(post.id), [0])
  assert.equal(source.view(0).unsaved, true)
  storage.setItem(source.storageKey, raw)
  source.reload()
  assert.equal(source.view(0).unsaved, false)
})

test('a lost local acknowledgement keeps the exact outbox until a durable retry', async () => {
  let full = false
  const disk = memory()
  const attempts: Parameters<SyncBridge['sync']>[0][] = []
  const album = openSocial(
    'album',
    {
      getItem: disk.getItem,
      setItem(id, value) {
        if (full) throw new Error('Quota')
        disk.setItem(id, value)
      },
    },
    {
      async invite() {},
      async sync(request) {
        attempts.push(request)
        full = attempts.length === 1
        return { connected: true, entries: [] }
      },
    },
  )
  album.setPosts([post])
  album.view(0).addComment(post.id, 'Hello')
  await album.sync()
  assert.equal(album.view(0).pending, 1)
  assert.equal(album.view(0).unsaved, true)
  assert.equal(openSocial('album', disk).view(0).pending, 1)
  album.view(0).toggleSave(post.id)
  album.reload()
  assert.equal(album.view(0).saved(post.id), true)
  await album.sync()
  assert.equal(attempts.length, 1)
  full = false
  await album.sync()
  assert.deepEqual(attempts[1], attempts[0])
  assert.equal(album.view(0).unsaved, false)
  const reopened = openSocial('album', disk)
  assert.equal(reopened.view(0).pending, 0)
  assert.equal(reopened.view(0).saved(post.id), true)
})

test('a local-only field in a stored reaction never crosses the native bridge', async () => {
  const disk = memory()
  const source = openSocial('album', disk)
  source.view(0).toggleLike(post.id)
  const stored = JSON.parse(disk.getItem(source.storageKey)!)
  stored.events[0].privateNote = 'Do not send'
  disk.setItem(source.storageKey, JSON.stringify(stored))
  let payload = ''
  const phone = openSocial('album', disk, {
    async invite() {},
    async sync({ entries }) {
      payload = entries[0]!.value
      return { connected: true, entries }
    },
  })
  phone.setPosts([post])
  await phone.sync()
  assert.deepEqual(Object.keys(JSON.parse(payload)), ['postId', 'author', 'at', 'kind', 'liked'])
  assert.doesNotMatch(payload, /Do not send|private-post/)
})

test('a corrupted reload during sync cancels the acknowledgement instead of replacing storage', async () => {
  const disk = memory()
  const album = openSocial('album', disk, {
    async invite() {},
    async sync() {
      disk.setItem(album.storageKey, '{')
      album.reload()
      return { connected: true, entries: [] }
    },
  })
  album.setPosts([post])
  album.view(0).toggleLike(post.id)
  await album.sync()
  assert.equal(disk.getItem(album.storageKey), '{')
  assert.equal(album.view(0).unsaved, true)
  assert.equal(album.view(0).pending, 1)
})

test('a contradictory bridge response does not acknowledge pending activity', async () => {
  const disk = memory()
  const album = openSocial('album', disk, {
    async invite() {},
    async sync() {
      return { connected: true, waiting: true, entries: [] }
    },
  })
  album.setPosts([post])
  album.view(0).toggleLike(post.id)
  await album.sync()
  assert.equal(album.view(0).status, 'offline')
  assert.equal(openSocial('album', disk).view(0).pending, 1)
})

test('polling an unchanged shared album does not rewrite photo history', async () => {
  const disk = memory()
  let writes = 0
  const album = openSocial(
    'album',
    {
      getItem: disk.getItem,
      setItem(key, value) {
        writes++
        disk.setItem(key, value)
      },
    },
    {
      async invite() {},
      async sync() {
        return { connected: true, entries: [] }
      },
    },
  )
  album.setPosts([post])
  album.view(0).toggleSave(post.id)
  await album.sync()
  const initial = writes
  await album.sync()
  assert.equal(writes, initial)
  assert.equal(album.view(0).status, 'connected')
})

test('stale photo callbacks cannot recreate local data after disconnect', async () => {
  let saved: string | null = null
  const album = openSocial('album', {
    getItem: () => saved,
    setItem: (_, value) => {
      saved = value
    },
  })
  album.view(1).toggleLike(post.id)
  const stale = album.view(0)
  await stale.disconnect(async () => {
    saved = null
  })
  stale.toggleLike(post.id)
  stale.toggleSave(post.id)
  stale.markSeen('story')
  stale.markActivityRead()
  assert.equal(stale.addComment(post.id, 'late'), false)
  assert.equal(saved, null)
})

test('only anonymous references and shared operations cross the iCloud bridge, with offline retry', async () => {
  const cloud = new Map<string, string>()
  const uploads: string[] = []
  let online = true
  const bridge: SyncBridge = {
    invite: async () => {},
    async sync({ room, entries }) {
      if (!online) throw new Error('test outage')
      assert.match(room, /^[a-f0-9]{64}$/)
      for (const { id, value } of entries) {
        assert.match(id, /^[a-f0-9]{64}$/)
        assert.doesNotMatch(value, /private-|story|saved/)
        uploads.push(id)
        cloud.set(id, value)
      }
      return {
        connected: true,
        entries: [
          { id: 'bad', value: 'not json' },
          ...Array.from(cloud, ([id, value]) => ({ id, value })).reverse(),
        ],
      }
    },
  }
  const storage = memory()
  const left = openSocial('private-album', storage, bridge)
  const right = openSocial('private-album', memory(), bridge)
  for (const device of [left, right]) device.setPosts([post])
  await left.sync()
  online = false
  left.view(0).toggleLike(post.id)
  left.view(0).addComment(post.id, 'I remember this')
  left.view(0).markSeen('private-story')
  left.view(0).toggleSave(post.id)
  await left.sync()
  assert.equal(left.view(0).status, 'offline')
  assert.equal(left.view(0).activity.length, 2)
  online = true
  const resumed = openSocial('private-album', storage, bridge)
  resumed.setPosts([post])
  await resumed.sync()
  await right.sync()
  assert.equal(right.view(1).status, 'connected')
  assert.deepEqual(right.view(1).likes(post.id), [0])
  assert.equal(right.view(1).comments(post.id)[0]!.text, 'I remember this')
  assert.equal(right.view(0).saved(post.id), false)
  right.view(1).addComment(post.id, 'Me too!')
  await right.sync()
  await resumed.sync()
  assert.equal(uploads.length, 3)
  assert.deepEqual(
    resumed
      .view(0)
      .comments(post.id)
      .map((c) => c.text),
    ['I remember this', 'Me too!'],
  )
  resumed.view(0).deleteComment(post.id, resumed.view(0).comments(post.id)[0]!.id)
  resumed.view(0).toggleLike(post.id)
  await resumed.sync()
  await right.sync()
  assert.deepEqual(
    right.view(1).activity.map((a) => a.text),
    ['Me too!'],
  )
})

test('sync serializes overlapping requests and preserves operations written mid-flight', async () => {
  let unblock!: () => void
  const gate = new Promise<void>((resolve) => {
    unblock = resolve
  })
  let entered!: () => void
  const started = new Promise<void>((resolve) => {
    entered = resolve
  })
  let active = 0
  let peak = 0
  const delivered: number[] = []
  const album = openSocial('album', memory(), {
    invite: async () => {},
    async sync({ entries }) {
      active++
      peak = Math.max(active, peak)
      entered()
      await gate
      delivered.push(entries.length)
      active--
      return { connected: true, entries }
    },
  })
  album.setPosts([post])
  album.view(0).toggleLike(post.id)
  const first = album.sync()
  await started
  album.view(0).addComment(post.id, 'late write')
  const second = album.sync()
  unblock()
  await Promise.all([first, second])
  assert.equal(peak, 1)
  assert.deepEqual(delivered, [1, 1])
  assert.equal(album.view(1).activity.length, 2)
})

test('a comment deleted before pairing is never sent, even after reopening the album', async () => {
  const storage = memory()
  const user = openSocial('album', storage).view(0)
  user.addComment(post.id, 'removed text')
  user.deleteComment(post.id, user.comments(post.id)[0]!.id)
  let payload = ''
  const next = openSocial('album', storage, {
    invite: async () => {},
    async sync(request) {
      payload = JSON.stringify(request)
      return { connected: true, entries: request.entries }
    },
  })
  next.setPosts([post])
  await next.sync()
  assert.ok(payload)
  assert.doesNotMatch(payload, /removed text/)
  assert.deepEqual(next.view(1).activity, [])
})

test('disconnect cancels a delayed reply so it cannot restore forgotten data', async () => {
  let unblock!: () => void
  const gate = new Promise<void>((resolve) => {
    unblock = resolve
  })
  let entered!: () => void
  const started = new Promise<void>((resolve) => {
    entered = resolve
  })
  const storage = memory()
  const album = openSocial('album', storage, {
    invite: async () => {},
    async sync({ entries }) {
      entered()
      await gate
      return { connected: true, entries }
    },
  })
  album.setPosts([post])
  album.view(1).toggleLike(post.id)
  const delayed = album.sync()
  await started
  album.cancel()
  storage.setItem(album.storageKey, '')
  unblock()
  await delayed
  assert.deepEqual(openSocial('album', storage).view(0).activity, [])
})

function captures(...ids: string[]) {
  const photos = ids.map((id) => ({
    id,
    url: '',
    width: 800,
    height: 1000,
    offset: 0,
    takenAt: Date.UTC(2024, 5, 10, 2, { C: 1, A: 2, B: 3 }[id]!),
  }))
  return makePosts(photos, 'latest', 0, 0)
}

test('backfilling a carousel keeps reactions with the original photo, including after a restart', () => {
  const storage = memory()
  const album = openSocial('pair', storage)
  album.setPosts(captures('A', 'B'))
  const first = album.view(0)
  first.toggleLike('A')
  first.addComment('A', 'Our favorite')
  first.toggleSave('A')
  const original = first.comments('A')[0]!
  const refreshed = captures('A', 'B', 'C')
  assert.deepEqual(
    refreshed[0]!.photos.map((item) => item.id),
    ['C', 'A', 'B'],
  )
  album.setPosts(refreshed)
  assert.deepEqual(album.view(1).likes('C'), [0])
  assert.deepEqual(album.view(1).comments('C'), [original])
  assert.equal(album.view(0).saved('C'), true)
  assert.equal(album.view(1).saved('C'), false)
  assert.deepEqual(
    album.view(0).activity.map((a) => a.postId),
    ['C', 'C'],
  )

  const resumed = openSocial('pair', storage)
  resumed.setPosts(captures('B', 'C'))
  assert.deepEqual(resumed.view(0).activity, [])
  assert.deepEqual(resumed.view(0).comments('C'), [])
  assert.equal(resumed.view(0).saved('C'), false)
  resumed.setPosts(refreshed)
  assert.deepEqual(resumed.view(0).comments('C'), [original])
  resumed.view(0).toggleLike('C')
  resumed.view(0).toggleSave('C')
  resumed.view(1).deleteComment('C', original.id)
  assert.deepEqual(resumed.view(0).comments('C'), [original])
  resumed.view(0).deleteComment('C', original.id)
  resumed.setPosts(captures('A', 'B'))
  assert.deepEqual(resumed.view(0).activity, [])
  assert.equal(resumed.view(0).saved('A'), false)
})

test('merged carousels show each person once and removing a reaction clears it on both originals', () => {
  const album = openSocial('pair', memory())
  const split = [...captures('A', 'B'), ...captures('C')]
  album.setPosts(split)
  for (const id of ['A', 'C']) {
    album.view(0).toggleLike(id)
    album.view(0).toggleSave(id)
    album.view(0).addComment(id, id)
  }
  album.view(1).toggleLike('C')
  album.setPosts(captures('C', 'A', 'B'))
  assert.deepEqual(album.view(1).likes('C').sort(), [0, 1])
  assert.equal(album.view(1).activity.length, 4)
  assert.deepEqual(
    album
      .view(1)
      .comments('C')
      .map((c) => c.text),
    ['A', 'C'],
  )
  album.view(0).toggleLike('C')
  album.view(0).toggleSave('C')
  album.setPosts(split)
  assert.deepEqual(album.view(0).likes('A'), [])
  assert.deepEqual(album.view(0).likes('C'), [1])
  assert.deepEqual(
    album
      .view(0)
      .comments('A')
      .map((c) => c.text),
    ['A'],
  )
  assert.deepEqual(
    album
      .view(0)
      .comments('C')
      .map((c) => c.text),
    ['C'],
  )
  assert.equal(album.view(0).saved('A'), false)
  assert.equal(album.view(0).saved('C'), false)
})

test('devices with different carousel covers sync likes, unlikes and comment deletions by original photo', async () => {
  const cloud = new Map<string, string>()
  const bridge: SyncBridge = {
    invite: async () => {},
    async sync({ entries }) {
      for (const { id, value } of entries) cloud.set(id, value)
      return { connected: true, entries: Array.from(cloud, ([id, value]) => ({ id, value })).reverse() }
    },
  }
  const earlier = openSocial('pair', memory(), bridge)
  const refreshed = openSocial('pair', memory(), bridge)
  earlier.setPosts(captures('A', 'B'))
  refreshed.setPosts(captures('C', 'A', 'B'))
  earlier.view(1).toggleLike('A')
  earlier.view(1).addComment('A', 'I love this')
  const original = earlier.view(1).comments('A')[0]!
  await earlier.sync()
  await refreshed.sync()
  assert.deepEqual(refreshed.view(1).likes('C'), [1])
  assert.deepEqual(refreshed.view(1).comments('C'), [original])
  refreshed.view(1).toggleLike('C')
  refreshed.view(1).deleteComment('C', original.id)
  await refreshed.sync()
  await earlier.sync()
  assert.deepEqual(earlier.view(0).activity, [])
  assert.deepEqual(refreshed.view(0).activity, [])
})

test('pairing excludes removed sources until those photos return, including via alternate IDs', async () => {
  const storage = memory()
  const local = openSocial('pair', storage)
  local.setPosts([post, { id: 'second' }])
  local.view(0).addComment('second', 'Still private')
  local.view(1).toggleLike('second')
  local.view(1).addComment(post.id, 'Visible to both')

  const uploads: string[][] = []
  const paired = openSocial('pair', storage, {
    invite: async () => {},
    async sync({ entries }) {
      uploads.push(entries.map((entry) => entry.value))
      return { connected: true, entries }
    },
  })
  paired.setPosts([post])
  await paired.sync()
  assert.equal(uploads[0]!.length, 1)
  assert.match(uploads[0]![0]!, /Visible to both/)
  assert.equal(paired.pending(), 0)
  assert.equal(paired.view(0).pending, 2)
  assert.equal(paired.view(0).paused, 2)
  await paired.sync()
  assert.deepEqual(uploads[1], [])

  paired.setPosts([{ id: post.id, photos: [{ id: 'duplicate', alternateIds: ['second'] }] }])
  assert.equal(paired.pending(), 2)
  assert.equal(paired.view(0).paused, 0)
  await paired.sync()
  assert.equal(uploads[2]!.length, 2)
  assert.match(uploads[2]!.join(''), /Still private/)
  assert.deepEqual(paired.view(0).likes(post.id), [1])
  assert.equal(paired.pending(), 0)
})

test('removing a source while hashing the upload withholds comments and likes', async () => {
  const sent: string[] = []
  const album = openSocial('pair', memory(), {
    invite: async () => {},
    async sync({ entries }) {
      sent.push(...entries.map((e) => e.value))
      return { connected: true, entries }
    },
  })
  album.setPosts([post])
  album.view(0).addComment(post.id, 'Private')
  album.view(1).toggleLike(post.id)
  const uploading = album.sync()
  album.setPosts([{ id: 'other' }])
  await uploading
  assert.deepEqual(sent, [])
  assert.equal(album.pending(), 0)
})

test('deleting a shared comment and unliking before source removal still clears the other phone', async () => {
  const cloud = new Map<string, string>()
  const bridge: SyncBridge = {
    invite: async () => {},
    async sync({ entries }) {
      for (const { id, value } of entries) cloud.set(id, value)
      return { connected: true, entries: Array.from(cloud, ([id, value]) => ({ id, value })) }
    },
  }
  const owner = openSocial('pair', memory(), bridge)
  const partner = openSocial('pair', memory(), bridge)
  owner.setPosts([post])
  partner.setPosts([post])
  owner.view(0).addComment(post.id, 'Removed')
  owner.view(0).toggleLike(post.id)
  await owner.sync()
  await partner.sync()
  assert.equal(partner.view(1).activity.length, 2)
  owner.view(0).deleteComment(post.id, owner.view(0).comments(post.id)[0]!.id)
  owner.view(0).toggleLike(post.id)
  owner.setPosts([{ id: 'other' }])
  await owner.sync()
  await partner.sync()
  assert.deepEqual(partner.view(1).activity, [])
  assert.equal(owner.pending(), 0)
})

test('only partner activity lights the heart, and each profile remembers reading it', () => {
  const storage = memory()
  const album = openSocial('one', storage)
  album.view(0).toggleLike('post')
  assert.equal(album.view(0).unread, false)
  assert.equal(album.view(1).unread, true)
  album.view(1).markActivityRead()
  const reloaded = openSocial('one', storage)
  assert.equal(reloaded.view(1).unread, false)
  reloaded.view(0).addComment('post', 'hi!')
  assert.equal(reloaded.view(1).unread, true)
  reloaded.view(1).toggleLike('post')
  reloaded.view(1).markActivityRead()
  assert.equal(reloaded.view(0).unread, true)
  assert.equal(reloaded.view(1).unread, false)
})
