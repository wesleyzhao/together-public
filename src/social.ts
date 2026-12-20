import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react'

import type { SessionStorage } from './practice'
import { practiceJournal, journalStorage, openJournal, contribution, type Contribution } from './journal'

type Person = 0 | 1
type Action =
  | { kind: 'like'; liked: boolean }
  | { kind: 'comment'; text: string }
  | { kind: 'delete'; target: string }
type Operation = Action & { id: string; postId: string; author: Person; at: number }
type Activity = { postId: string; author: Person; at: number; text?: string }
type Comment = { id: string; author: Person; at: number; text: string }
type Status = 'local' | 'waiting' | 'connected' | 'syncing' | 'offline'
type Entry = { id: string; value: string }

export interface SyncBridge {
  invite(options: { room: string }): Promise<void>
  sync(options: {
    room: string
    entries: Entry[]
    knownSpaces?: string[]
  }): Promise<{ connected: boolean; waiting?: boolean; entries: Entry[] }>
}

export const plugin = registerPlugin<
  SyncBridge & {
    hash(options: { values: string[] }): Promise<{ digests: string[] }>
    resetBinding(options: { room: string }): Promise<void>
    checkSharing(options: {
      action: 'inspect' | 'start' | 'invite' | 'remove' | 'reply'
      checkID?: string
    }): Promise<{
      state: 'none' | 'local' | 'waiting' | 'shared' | 'received' | 'unverified'
      checkID?: string
      canReply?: boolean
      reopened?: boolean
      sameAccountReply?: boolean
    }>
    addListener(event: 'shareChanged', callback: () => void): Promise<PluginListenerHandle>
  }
>('TogetherSync')

interface Data {
  events: Operation[]
  pending: string[]
  saved: [string[], string[]]
  seen: [string[], string[]]
  connected: boolean
  activityReadAt?: [number, number]
}

const key = (albumId: string) => 'together.social.v1.' + albumId
const validId = /^[a-f0-9]{64}$/
const limit = 2200

function validEvent(e: Operation) {
  return (
    e &&
    typeof e.id === 'string' &&
    validId.test(e.id) &&
    (e.author === 0 || e.author === 1) &&
    Number.isSafeInteger(e.at) &&
    e.at > 0 &&
    e.at < 8.64e15 &&
    typeof e.postId === 'string' &&
    e.postId.length > 0 &&
    ((e.kind === 'like' && typeof e.liked === 'boolean') ||
      (e.kind === 'comment' &&
        typeof e.text === 'string' &&
        e.text.length <= limit &&
        e.text.trim().length > 0) ||
      (e.kind === 'delete' && typeof e.target === 'string' && validId.test(e.target)))
  )
}

function parse(raw: string | null): Data {
  if (raw === null) return { events: [], pending: [], saved: [[], []], seen: [[], []], connected: false }
  const data: Data = JSON.parse(raw)
  const strings = (list: string[]) => Array.isArray(list) && list.every((id) => typeof id === 'string')
  if (
    !Array.isArray(data.events) ||
    !data.events.every(validEvent) ||
    !strings(data.pending) ||
    (data.activityReadAt !== undefined &&
      (!Array.isArray(data.activityReadAt) ||
        data.activityReadAt.length !== 2 ||
        !data.activityReadAt.every((at) => Number.isSafeInteger(at) && at >= 0 && at < 8.64e15))) ||
    ![data.saved, data.seen].every(
      (pair) => Array.isArray(pair) && pair.length === 2 && pair.every(strings),
    ) ||
    typeof data.connected !== 'boolean'
  )
    throw new Error('Invalid activity data')
  const ids = new Set(data.events.map((event) => event.id))
  if (ids.size !== data.events.length || !data.pending.every((id) => ids.delete(id)))
    throw new Error('Invalid activity queue')
  return data
}

// Keep the original property order for idempotent retries. Never forward extra
// fields from a stored record across the native bridge.
function wire(event: Operation, postId: string): Entry {
  const { id, author, at, kind } = event
  const payload =
    kind === 'like'
      ? { liked: event.liked }
      : kind === 'comment'
        ? { text: event.text }
        : { target: event.target }
  return { id, value: JSON.stringify({ postId, author, at, kind, ...payload }) }
}

// Keep the latest reaction and each delete marker. An out-of-order sync must not
// revive an unlike or upload a comment that was removed before sharing began.
function reconcile(data: Data, currentPost: (photoId: string) => string | undefined) {
  const { events } = data
  const activity: Activity[] = []
  const likes = new Map<string, Person[]>()
  const comments = new Map<string, Comment[]>()
  const reactions = new Set<string>()
  const removed = new Set(
    events.flatMap((e) => (e.kind === 'delete' ? [e.postId + e.author + e.target] : [])),
  )
  const discarded = new Set<string>()
  const sorted = events.slice().sort((a, b) => b.at - a.at || b.id.localeCompare(a.id))
  for (const event of sorted) {
    const { postId: photoId, author, at, id } = event
    const postId = currentPost(photoId)
    if (event.kind === 'like') {
      if (reactions.has(photoId + author)) {
        discarded.add(id)
        continue
      }
      reactions.add(photoId + author)
      if (!postId || !event.liked || likes.get(postId)?.includes(author)) continue
      likes.set(postId, [...(likes.get(postId) ?? []), author])
      activity.push({ postId, at, author })
    }
    if (event.kind === 'comment') {
      if (removed.has(photoId + author + id)) {
        discarded.add(id)
        continue
      }
      if (!postId) continue
      const list = comments.get(postId) ?? []
      list.push({ id, at, author, text: event.text })
      comments.set(postId, list)
      activity.push({ postId, at, author, text: event.text })
    }
  }
  if (discarded.size) {
    data.events = events.filter((e) => !discarded.has(e.id))
    data.pending = data.pending.filter((id) => !discarded.has(id))
  }
  for (const list of comments.values()) list.reverse()
  return { activity, likes, comments, latest: sorted[0]?.at ?? 0 }
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// Custom WKWebView schemes don't always get Web Crypto's secure-context API.
async function digest(values: string[]) {
  if (Capacitor.getPlatform() !== 'ios') {
    return Promise.all(
      values.map(async (value) =>
        hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))),
      ),
    )
  }
  const hashes: string[] = []
  for (let i = 0; i < values.length; i += 1000) {
    const batch = values.slice(i, i + 1000)
    const { digests } = await plugin.hash({ values: batch })
    if (digests.length !== batch.length || !digests.every((id) => validId.test(id)))
      throw new Error('Incomplete identifier batch')
    hashes.push(...digests)
  }
  return hashes
}

function cloudMessage(error: unknown, fallback: string) {
  return error instanceof Capacitor.Exception && !error.code ? error.message : fallback
}

export async function resetBinding(albumId: string) {
  if (Capacitor.getPlatform() !== 'ios' || !Capacitor.isPluginAvailable('TogetherSync')) return
  try {
    const [room] = await digest(['album:' + albumId])
    await plugin.resetBinding({ room: room! })
  } catch (error) {
    // Capacitor proxies expose a function even when a bridge lacks the method.
    if (!(error instanceof Capacitor.Exception && error.code === 'UNIMPLEMENTED')) throw error
  }
}

const browserStorage = {
  getItem: (id: string) => localStorage.getItem(id),
  setItem: (id: string, value: string) => localStorage.setItem(id, value),
}

type Posts = readonly { id: string; photos?: readonly { id: string; alternateIds?: string[] }[] }[]

export function openSocial(
  albumId: string,
  storage = browserStorage,
  bridge?: SyncBridge,
  journal?: ReturnType<typeof openJournal>,
) {
  const storageKey = key(albumId)
  let storageError: string | null = null
  let unreadable = false
  let dirty = false
  let syncError: string | null = null
  function read() {
    try {
      const saved = parse(storage.getItem(storageKey))
      unreadable = false
      storageError = null
      return saved
    } catch {
      unreadable = true
      storageError = 'Couldn’t read saved activity. New reactions and comments will be lost on restart.'
    }
  }

  // Stored postId is the cover photo when the action happened. Keep it intact
  // even if an earlier photo becomes the cover or a carousel splits later.
  let byPhoto: Map<string, string> | undefined
  const currentPost = (photoId: string) => (byPhoto ? byPhoto.get(photoId) : photoId)
  let data = read() ?? parse(null)
  let feed = reconcile(data, currentPost)
  let status: Status = 'local'
  let revision = 0
  const listeners = new Set<() => void>()
  function publish() {
    revision++
    listeners.forEach((notify) => notify())
  }

  function save(sent?: Set<string>) {
    if (suspended) return
    dirty = true
    if (unreadable) return publish()
    try {
      // Keep pending IDs in memory until the acknowledgement is durable.
      const next = sent ? { ...data, pending: data.pending.filter((id) => !sent.has(id)) } : data
      storage.setItem(storageKey, JSON.stringify(next))
      data = next
      dirty = false
      storageError = null
    } catch {
      storageError = 'Activity is only in memory. Free up space to save it on this device.'
    }
    publish()
  }

  function record(author: Person, photoIds: string[], action: Action) {
    if (suspended) return
    for (const postId of photoIds) {
      const id = hex(crypto.getRandomValues(new Uint8Array(32)))
      const at = Math.max(Date.now(), feed.latest + 1)
      data.events.push({ id, postId, author, at, ...action })
      data.pending.push(id)
    }
    feed = reconcile(data, currentPost)
    save()
  }

  let suspended = false
  // Let already-started local journal transactions finish before a disconnect
  // clears the album. A network request can be invalidated without waiting for it.
  const writing = new Set<Promise<void>>()
  async function journalWrite(operation: Promise<void>) {
    writing.add(operation)
    try {
      await operation
    } finally {
      writing.delete(operation)
    }
  }
  function cancel() {
    generation++
    inFlight = undefined
  }
  let generation = 0
  let inFlight: Promise<void> | undefined
  let queued = false
  const roomName = 'album:' + albumId
  const postName = (id: string) => 'post:' + albumId + ':' + id
  const knownPosts = new Map<string, string>()
  const hashed = new Set<string>()

  function outbox() {
    if (!data.pending.length || !byPhoto) return []
    const pending = new Set(data.pending)
    // Removing an album hides unsent activity. Undo markers can still clear
    // previously shared reactions on a phone that has kept the original photo.
    return data.events.filter(
      (event) =>
        pending.has(event.id) &&
        (byPhoto?.has(event.postId) ||
          event.kind === 'delete' ||
          (event.kind === 'like' && !event.liked)),
    )
  }

  async function exchange(cloud: SyncBridge, current: number) {
    const pending = outbox()
    const [room, ...hashes] = await digest([roomName, ...pending.map((e) => postName(e.postId))])
    if (current !== generation) return
    // Sources and pending actions can change while the native bridge hashes IDs.
    const ready = new Set(outbox().map((event) => event.id))
    const entries = pending.flatMap((event, i) => (ready.has(event.id) ? [wire(event, hashes[i]!)] : []))
    if (journal) entries.push(...journal.outbox())
    const knownSpaces = journal?.knownIds()
    const result = await cloud.sync({ room: room!, entries, knownSpaces })
    if (current !== generation) return
    if (
      typeof result.connected !== 'boolean' ||
      !Array.isArray(result.entries) ||
      (result.connected && result.waiting)
    )
      throw new Error('Invalid sync response')
    if (!result.connected && !result.waiting && status === 'local' && !data.connected && !syncError)
      return
    let sent: Set<string> | undefined
    let received = false
    if (result.connected) {
      const spaces: Contribution[] = []
      const skippedSpaces: string[] = []
      const photos: Operation[] = []
      const known = new Set(data.events.map((e) => e.id))
      for (const { id, value } of result.entries) {
        if (!validId.test(id) || known.has(id)) continue
        try {
          const event = JSON.parse(value)
          if (event.kind === 'space') {
            const entry = contribution(id, event)
            if (entry) spaces.push(entry)
            else skippedSpaces.push(id)
            continue
          }
          const photo = { ...event, id }
          if (!validEvent(photo) || !validId.test(photo.postId)) continue
          photos.push(photo)
          known.add(id)
        } catch {
          // A malformed or newer record must not hide the rest of the thread.
        }
      }
      // Empty syncs and shared journal posts require no album-wide photo hashing.
      if (photos.length) {
        const fresh = Array.from(byPhoto?.keys() ?? []).filter((id) => !hashed.has(id))
        const digests = await digest(fresh.map(postName))
        if (current !== generation) return
        fresh.forEach((id, i) => {
          knownPosts.set(digests[i]!, id)
          hashed.add(id)
        })
      }
      sent = new Set(entries.map((entry) => entry.id))
      if (journal) await journalWrite(journal.accept(spaces, sent, skippedSpaces))
      if (current !== generation) return
      for (const event of photos) {
        const postId = knownPosts.get(event.postId)
        if (!postId || !currentPost(postId)) continue
        data.events.push({ ...event, postId })
        received = true
      }
      if (received) feed = reconcile(data, currentPost)
    }
    const changed =
      received || result.connected !== data.connected || data.pending.some((id) => sent?.has(id))
    data.connected = result.connected
    status = result.connected ? 'connected' : result.waiting ? 'waiting' : 'local'
    syncError = null
    // A foreground poll or journal-only update shouldn't rewrite photo history.
    if (changed || dirty) save(sent)
    else publish()
  }

  function sync(): Promise<void> {
    if (suspended || unreadable || !bridge || !albumId) return Promise.resolve()
    if (inFlight) {
      queued = true
      return inFlight
    }
    const current = generation
    const cloud = bridge
    async function run() {
      do {
        queued = false
        // Retry the local commit first. Never send an operation whose only
        // recoverable copy is in this WebView's memory.
        if (dirty) save()
        if (dirty || current !== generation) return
        if (data.connected) {
          status = 'syncing'
          publish()
        }
        try {
          await exchange(cloud, current)
        } catch (error) {
          if (current !== generation) return
          status = 'offline'
          syncError = cloudMessage(error, 'iCloud is unavailable. Changes will sync when you reconnect.')
          publish()
        }
      } while (queued && current === generation)
    }
    inFlight = run().finally(() => {
      if (current === generation) inFlight = undefined
    })
    return inFlight
  }

  async function invite() {
    if (!bridge || !albumId || suspended || unreadable) return
    const current = generation
    try {
      const [room] = await digest([roomName])
      if (current !== generation) return
      await bridge.invite({ room: room! })
      if (current !== generation) return
      syncError = null
    } catch (error) {
      if (current !== generation) return
      syncError = cloudMessage(error, 'Couldn’t open sharing. Check your iCloud account and connection.')
    }
    publish()
  }

  function view(viewer: Person) {
    const likes = (id: string) => feed.likes.get(id) ?? []
    const comments = (id: string) => feed.comments.get(id) ?? []
    const saved = (id: string) => data.saved[viewer].some((photoId) => currentPost(photoId) === id)
    const seen = (id: string) => data.seen[viewer].includes(id)
    const newest = feed.activity.find((event) => event.author !== viewer)?.at ?? 0
    const unread = newest > (data.activityReadAt?.[viewer] ?? 0)
    const deferredPosts = journal?.deferred() ?? 0
    const pendingPosts = (journal?.pending() ?? 0) + deferredPosts
    return {
      unread,
      pendingPosts,
      deferredPosts,
      pending: data.pending.length + pendingPosts,
      paused: data.pending.length - outbox().length,
      markActivityRead() {
        if (!unread || suspended) return
        data.activityReadAt ??= [0, 0]
        data.activityReadAt[viewer] = newest
        save()
      },
      likes,
      comments,
      saved,
      seen,
      invite,
      sync,
      status,
      unsaved: !!storageError,
      retrySave: dirty && !unreadable ? () => save() : undefined,
      error: storageError ?? syncError ?? journal?.error(),
      async disconnect(clear: () => Promise<void>) {
        if (suspended) return
        suspended = true
        cancel()
        try {
          await Promise.allSettled(writing)
          await clear()
        } catch (error) {
          await journal?.load()
          suspended = false
          if (status === 'syncing') status = data.connected ? 'connected' : 'local'
          publish()
          throw error
        }
      },
      entries: journal?.entries() ?? [],
      spacesLoaded: !!journal?.error() || !!journal?.ready(),
      spacesReady: journal?.ready() ?? false,
      async publish(space: Contribution['space'], day: string, text: string, promptVersion?: 2) {
        if (suspended || !journal) throw new Error('Storage unavailable.')
        const current = generation
        await journalWrite(
          journal.post({
            id: hex(crypto.getRandomValues(new Uint8Array(32))),
            space,
            day,
            text,
            author: viewer,
            at: Date.now(),
            ...(promptVersion !== undefined && { promptVersion }),
          }),
        )
        if (current === generation) publish()
      },
      activity: feed.activity,
      toggleLike(id: string) {
        const originals = data.events
          .filter(
            (event) =>
              event.kind === 'like' &&
              event.liked &&
              event.author === viewer &&
              currentPost(event.postId) === id,
          )
          .map((event) => event.postId)
        record(viewer, originals.length ? originals : [id], { kind: 'like', liked: !originals.length })
        return !suspended && !storageError
      },
      addComment(id: string, text: string) {
        if (suspended || !text.trim()) return false
        record(viewer, [id], { kind: 'comment', text: text.trim().slice(0, limit) })
        return !storageError
      },
      deleteComment(id: string, target: string) {
        const original = data.events.find((event) => event.id === target && event.kind === 'comment')
        if (original && original.author === viewer && currentPost(original.postId) === id) {
          record(viewer, [original.postId], { kind: 'delete', target })
        }
      },
      toggleSave(id: string) {
        if (suspended) return false
        const current = data.saved[viewer]
        data.saved[viewer] = saved(id)
          ? current.filter((photoId) => currentPost(photoId) !== id)
          : [...current, id]
        save()
        return !storageError
      },
      markSeen(id: string) {
        if (suspended || seen(id)) return
        data.seen[viewer] = [...data.seen[viewer].slice(-63), id]
        save()
      },
    }
  }

  return {
    view,
    sync,
    storageKey,
    photoIndex: () => byPhoto,
    setPosts(next: Posts) {
      const index = new Map<string, string>()
      for (const post of next) {
        index.set(post.id, post.id)
        for (const photo of post.photos ?? []) {
          index.set(photo.id, post.id)
          for (const id of photo.alternateIds ?? []) index.set(id, post.id)
        }
      }
      if (
        index.size === byPhoto?.size &&
        [...index].every(([id, current]) => byPhoto?.get(id) === current)
      )
        return
      byPhoto = index
      feed = reconcile(data, currentPost)
      publish()
    },
    reload() {
      if (suspended || dirty) return
      cancel()
      data = read() ?? data
      if (status === 'syncing') status = data.connected ? 'connected' : 'local'
      feed = reconcile(data, currentPost)
      publish()
    },
    cancel,
    async loadSpaces() {
      await journal?.load()
      publish()
    },
    pending: () => outbox().length + (journal?.pending() ?? 0),
    snapshot: () => revision,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
  }
}

export function forgetSocial(albumId: string) {
  localStorage.removeItem(key(albumId))
}

export function useSocial(
  albumId: string,
  viewer: Person,
  posts: Posts = [],
  localOnly = false,
  practice?: SessionStorage,
) {
  const cloud = !practice && !localOnly && Capacitor.getPlatform() === 'ios' ? plugin : undefined
  const store = useMemo(
    () =>
      openSocial(
        albumId,
        practice ?? browserStorage,
        cloud,
        openJournal(practice ? practiceJournal() : journalStorage(albumId)),
      ),
    [albumId, cloud, practice],
  )
  const version = useSyncExternalStore(store.subscribe, store.snapshot)
  const social = useMemo(() => store.view(viewer), [store, viewer, version])
  const pending = cloud && !social.unsaved ? social.pending - social.paused - social.deferredPosts : 0
  const photoIndex = store.photoIndex()

  useLayoutEffect(() => {
    store.setPosts(posts)
  }, [store, posts])

  useEffect(() => {
    void store.loadSpaces()
    const refresh = () => {
      if (!document.hidden) void store.sync()
    }
    const updated = (e: StorageEvent) => {
      if (e.key === store.storageKey) store.reload()
    }
    window.addEventListener('storage', updated)
    document.addEventListener('visibilitychange', refresh)
    const listener = cloud?.addListener('shareChanged', refresh).catch(() => undefined)
    return () => {
      store.cancel()
      window.removeEventListener('storage', updated)
      document.removeEventListener('visibilitychange', refresh)
      void listener?.then((handle) => handle?.remove()).catch(() => undefined)
    }
  }, [store, cloud])

  useEffect(() => {
    if (photoIndex?.size && social.spacesLoaded) void store.sync()
  }, [store, photoIndex, social.spacesLoaded])

  const paired = social.status !== 'local'
  useEffect(() => {
    if (!paired) return
    const timer = window.setInterval(() => {
      if (!document.hidden) void store.sync()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [store, paired])

  useEffect(() => {
    if (!pending || social.status !== 'connected') return
    const timeout = window.setTimeout(store.sync, 500)
    return () => window.clearTimeout(timeout)
  }, [store, social.status, pending])

  return social
}

export type Social = ReturnType<typeof useSocial>
