import { get, update } from 'idb-keyval'
import { apps, isAppId, type Space } from './catalog'
import { secondEdition } from './connect/edition'
import { localDay } from './spaces'

const policy = (space: Space) => apps.find((app) => app.id === space)?.post

export type Contribution = {
  id: string
  space: Space
  day: string
  author: 0 | 1
  at: number
  text: string
  promptVersion?: 2
}

type Log = { entries: Contribution[]; pending: string[] }
type Wire = { id: string; value: string }
const empty = (): Log => ({ entries: [], pending: [] })
export const journalKey = (album: string) => 'together.spaces.1.' + album

export function practiceJournal(): ReturnType<typeof journalStorage> {
  let current = empty()
  return {
    read: async () => current,
    change: async (edit) => (current = edit(current)),
  }
}

// A separate IndexedDB transaction keeps photos out of the small localStorage
// quota used by feed activity and rejects duplicate submissions from other tabs.
export function journalStorage(album: string) {
  return {
    read: () => get<Log>(journalKey(album)),
    change: async (edit: (log: Log) => Log) => {
      let next: Log
      await update<Log>(journalKey(album), (current) => (next = edit(current ?? empty())))
      return next!
    },
  }
}

const validID = (id: string) => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)

// A newer installation may have saved records for an app missing from this
// build. Preserve their exact local data and queue without publishing them.
function checked(log: Log = empty()) {
  if (!Array.isArray(log.entries) || !Array.isArray(log.pending)) throw new Error('Unreadable data')
  const ids = new Set<string>()
  const unavailable = new Set<string>()
  const active = empty()
  const deferred = empty()
  for (const entry of log.entries) {
    if (!validID(entry.id) || ids.has(entry.id)) throw new Error('Unreadable post ID')
    ids.add(entry.id)
    if (isAppId(entry.space) && !apps.some((app) => app.id === entry.space)) {
      unavailable.add(entry.id)
      deferred.entries.push(entry)
      continue
    }
    const clean = contribution(entry.id, entry)
    if (!clean) throw new Error('Unreadable post')
    active.entries.push(clean)
  }
  for (const id of log.pending) {
    if (!ids.delete(id)) throw new Error('Unknown or duplicate pending post')
    const queue = unavailable.has(id) ? deferred : active
    queue.pending.push(id)
  }
  return { active, deferred, unavailable }
}

// iOS checks the bytes of a retry. Preserve the member order of existing posts.
function wire({ id, space, day, text, author, at, promptVersion }: Contribution): Wire {
  return { id, value: JSON.stringify({ kind: 'space', space, day, text, author, at, promptVersion }) }
}

function valid(e: Contribution) {
  if (
    !validID(e.id) ||
    (e.author !== 0 && e.author !== 1) ||
    !Number.isSafeInteger(e.at) ||
    e.at < 1 ||
    e.at >= 8.64e15 ||
    typeof e.day !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(e.day) ||
    localDay(new Date(e.day + 'T12:00:00')) !== e.day ||
    (e.promptVersion !== undefined && (e.space !== 'connect' || e.promptVersion !== 2)) ||
    typeof e.text !== 'string' ||
    !e.text.trim()
  )
    return false
  const rules = policy(e.space)
  if (!rules) return false
  try {
    return rules.valid(e.text)
  } catch {
    // A structured app payload that cannot be decoded must not end a sync.
    return false
  }
}

// An append-only module can publish many turns or changes per person per
// day. Each immutable post keeps its own ID, even if two turns share a time.
const slot = (e: Contribution) =>
  policy(e.space)?.keep === 'all' ? e.id : [e.space, e.day, e.author].join(':')

function needsEdition(entry: Contribution) {
  return entry.space === 'connect' && entry.day >= secondEdition && entry.promptVersion === undefined
}

function merge(log: Log, incoming: Contribution[], unavailable: Set<string>) {
  const byId = new Map(log.entries.map((entry) => [entry.id, entry]))
  for (const raw of incoming) {
    if (unavailable.has(raw.id)) continue
    const entry = contribution(raw.id, raw)
    if (!entry) continue
    const prior = byId.get(entry.id)
    if (!prior) byId.set(entry.id, entry)
    // A legacy client kept the answer but dropped the edition. Only repair
    // this one missing field on an otherwise identical, already synced post.
    else if (
      needsEdition(prior) &&
      entry.promptVersion === 2 &&
      !log.pending.includes(entry.id) &&
      prior.space === entry.space &&
      prior.day === entry.day &&
      prior.at === entry.at &&
      prior.author === entry.author &&
      prior.text === entry.text
    ) {
      byId.set(entry.id, entry)
    }
  }
  return reconcile([...byId.values()])
}

// Resolve concurrent offline posts per app, breaking ties by event ID regardless of arrival order.
function reconcile(entries: Contribution[]) {
  const winners = new Map<string, Contribution>()
  for (const entry of entries) {
    const prior = winners.get(slot(entry))
    const diff = prior ? entry.at - prior.at || entry.id.localeCompare(prior.id) : 0
    if (!prior || (policy(entry.space)?.keep === 'latest' ? diff > 0 : diff < 0))
      winners.set(slot(entry), entry)
  }
  return Array.from(winners.values()).sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
}

export function openJournal(storage: ReturnType<typeof journalStorage>) {
  let state = checked()
  let ready = false
  let error = ''
  // Only remember discarded revisions during this session. A new installation
  // or a fresh read must be able to reconstruct state from the cloud.
  const processed = new Set<string>()
  function knownIds() {
    const known = new Set(processed)
    const log = state.active
    const pending = new Set(log.pending)
    for (const entry of log.entries) {
      if (!needsEdition(entry) || pending.has(entry.id)) known.add(entry.id)
    }
    return [...known]
  }
  async function change(edit: (active: Log, absent: Set<string>) => Log) {
    let next!: ReturnType<typeof checked>
    await storage.change((saved) => {
      next = checked(saved)
      next.active = edit(next.active, next.unavailable)
      if (!next.unavailable.size) return next.active
      return {
        entries: [...next.active.entries, ...next.deferred.entries],
        pending: [...next.active.pending, ...next.deferred.pending],
      }
    })
    // Only advance the in-memory view after the transaction commits.
    state = next
  }
  async function load() {
    try {
      state = checked(await storage.read())
      processed.clear()
      ready = true
      error = ''
    } catch {
      ready = false
      error = 'Couldn’t read shared posts on this device. Try reopening Together.'
    }
  }
  async function post(entry: Contribution) {
    if (!ready || !valid(entry)) throw new Error('Couldn’t save this post. Try again.')
    if (entry.day !== localDay(new Date())) throw new Error('The day changed. Reopen this space.')
    await change((current, absent) => {
      if (absent.has(entry.id) || current.entries.some((e) => e.id === entry.id))
        throw new Error('Duplicate post ID')
      const prior = current.entries.find((e) => slot(e) === slot(entry))
      if (prior && policy(entry.space)?.keep !== 'latest') throw new Error('Already posted today.')
      if (prior && prior.at >= entry.at) entry = { ...entry, at: prior.at + 1 }
      if (entry.at >= 8.64e15 || new TextEncoder().encode(wire(entry).value).length > 16_384)
        throw new Error('This post cannot be synced.')
      const entries = reconcile([...current.entries, entry])
      const queued = new Set([...current.pending, entry.id])
      return { entries, pending: entries.filter((e) => queued.has(e.id)).map((e) => e.id) }
    })
  }
  function outbox(): Wire[] {
    if (!ready) return []
    const log = state.active
    const pending = new Set(log.pending)
    return log.entries.filter((entry) => pending.has(entry.id)).map(wire)
  }
  async function accept(incoming: Contribution[], sent: Set<string>) {
    const { active: log, unavailable } = state
    if (!ready || (!incoming.length && !log.pending.some((id) => sent.has(id)))) return
    const fresh = merge(log, incoming, unavailable)
    if (
      fresh.length !== log.entries.length ||
      fresh.some((entry, i) => entry !== log.entries[i]) ||
      log.pending.some((id) => sent.has(id))
    ) {
      await change((current, absent) => {
        const entries = merge(current, incoming, absent)
        const pending = new Set(current.pending)
        return {
          entries,
          pending: entries.filter((e) => pending.has(e.id) && !sent.has(e.id)).map((e) => e.id),
        }
      })
    }
    for (const entry of incoming) {
      if (valid(entry)) processed.add(entry.id)
    }
  }
  return {
    load,
    post,
    outbox,
    knownIds,
    accept,
    ready: () => ready,
    error: () =>
      error ||
      (state.unavailable.size
        ? 'Some posts need a different version of Together. They remain on this device.'
        : ''),
    entries: () => state.active.entries,
    pending: () => state.active.pending.length,
    deferred: () => state.deferred.pending.length,
  }
}

export function contribution(id: string, event: Contribution) {
  const { space, author, day, at, text, promptVersion } = event
  const entry = {
    id,
    space,
    author,
    day,
    at,
    text,
    ...(promptVersion !== undefined && { promptVersion }),
  }
  if (valid(entry)) return entry
}
