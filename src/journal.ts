import { get, update } from 'idb-keyval'
import { apps, type Space } from './catalog'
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

function checked(log: Log = empty()): Log {
  if (!Array.isArray(log.entries) || !Array.isArray(log.pending)) throw new Error('Unreadable data')
  const ids = new Set<string>()
  const entries = log.entries.map((entry) => {
    const clean = contribution(entry.id, entry)
    if (!clean || ids.has(clean.id)) throw new Error('Unreadable post')
    ids.add(clean.id)
    return clean
  })
  if (!log.pending.every((id) => ids.delete(id))) throw new Error('Unknown or duplicate pending post')
  return { entries, pending: log.pending }
}

function valid(e: Contribution) {
  if (
    typeof e.id !== 'string' ||
    !/^[a-f0-9]{64}$/.test(e.id) ||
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
  return policy(e.space)?.valid(e.text) ?? false
}

const slot = (e: Contribution) => e.space + e.day + e.author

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
  let log = empty()
  let ready = false
  let error = ''
  async function load() {
    try {
      log = checked(await storage.read())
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
    log = await storage.change((saved) => {
      const current = checked(saved)
      if (current.entries.some((e) => e.id === entry.id)) throw new Error('Duplicate post ID')
      const prior = current.entries.find((e) => slot(e) === slot(entry))
      if (prior && policy(entry.space)?.keep !== 'latest') throw new Error('Already posted today.')
      if (prior && prior.at >= entry.at) entry = { ...entry, at: prior.at + 1 }
      const entries = reconcile([...current.entries, entry])
      const queued = new Set([...current.pending, entry.id])
      return { entries, pending: entries.filter((e) => queued.has(e.id)).map((e) => e.id) }
    })
  }
  function outbox(): Wire[] {
    if (!ready) return []
    const pending = new Set(log.pending)
    return (
      log.entries
        .filter((e) => pending.has(e.id))
        // iOS compares retries byte for byte. Keep the original post order even
        // when a reload or a second edit has rebuilt the entry via contribution().
        .map(({ id, space, day, text, author, at, promptVersion }) => ({
          id,
          value: JSON.stringify({ kind: 'space', space, day, text, author, at, promptVersion }),
        }))
    )
  }
  async function accept(incoming: Contribution[], sent: Set<string>) {
    if (!ready || (!incoming.length && !log.pending.some((id) => sent.has(id)))) return
    const fresh = reconcile([...log.entries, ...incoming])
    if (
      fresh.length === log.entries.length &&
      fresh.every((e, i) => e.id === log.entries[i].id) &&
      !log.pending.some((id) => sent.has(id))
    )
      return
    log = await storage.change((saved) => {
      const current = checked(saved)
      // A replayed ID must never insert a second copy into a different slot.
      const ids = new Set(current.entries.map((e) => e.id))
      const additions = incoming.filter((e) => {
        if (ids.has(e.id) || !valid(e)) return false
        ids.add(e.id)
        return true
      })
      const entries = reconcile([...current.entries, ...additions])
      const pending = new Set(current.pending)
      return {
        entries,
        pending: entries.filter((e) => pending.has(e.id) && !sent.has(e.id)).map((e) => e.id),
      }
    })
  }
  return {
    load,
    post,
    outbox,
    accept,
    ready: () => ready,
    error: () => error,
    entries: () => log.entries,
    pending: () => log.pending.length,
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
