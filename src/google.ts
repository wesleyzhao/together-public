import type { Album, Photo } from './model'

export type Transport = (url: string, body?: string) => Promise<string>

const identifier = /^[a-zA-Z0-9_-]+$/

export function isAlbumLink(link: string): boolean {
  try {
    if (typeof link !== 'string') return false
    const url = new URL(link)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
    if (url.hostname === 'photos.app.goo.gl') return /^\/[\w-]+\/?$/.test(url.pathname)
    return (
      url.hostname === 'photos.google.com' &&
      /^\/(?:u\/\d+\/)?share\/[\w-]+\/?$/.test(url.pathname) &&
      identifier.test(url.searchParams.get('key') ?? '')
    )
  } catch {
    return false
  }
}

type Page = {
  id: string
  key: string
  title: string
  total: number
  next: string | null
  photos: Photo[]
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) < 8.64e15
}

function photo(row: unknown): Photo | undefined {
  if (!Array.isArray(row) || !Array.isArray(row[1])) return
  const [id, [url, width, height], takenAt, contentKey, offset, addedAt] = row
  if (typeof id !== 'string' || !identifier.test(id) || !isTime(takenAt)) return
  if (typeof url !== 'string' || !/^https:\/\/lh\d+\.googleusercontent\.com\/[^\s?#]+$/.test(url)) return
  if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0) return
  return {
    id,
    url,
    width,
    height,
    takenAt,
    ...(typeof contentKey === 'string' && /^[a-zA-Z0-9_-]{27}$/.test(contentKey) && { contentKey }),
    offset: Number.isInteger(offset) && Math.abs(offset) <= 14 * 3_600_000 ? offset : 0,
    ...(isTime(addedAt) && { addedAt }),
    ...(row[9]?.['146008172'] && { video: true }),
  }
}

// Google's shared-page data and pagination RPC return the same positional arrays.
function page(data: unknown): Page | undefined {
  if (!Array.isArray(data) || !Array.isArray(data[3])) return
  const [, rows, token, meta] = data
  const [id, title] = meta
  const key = meta[19]
  const total = meta[21]
  if (typeof id !== 'string' || !identifier.test(id) || typeof title !== 'string') return
  if (!Array.isArray(rows) && !(rows === null && total === 0)) return
  const photos = (rows ?? []).map(photo).filter((item: Photo | undefined) => item !== undefined)
  if (!photos.length && (rows?.length || total > 0)) return
  return {
    id,
    title: title.trim() || 'Shared album',
    photos,
    total: Number.isSafeInteger(total) && total > 0 ? total : photos.length,
    key: typeof key === 'string' && identifier.test(key) ? key : '',
    next: typeof token === 'string' && token ? token : null,
  }
}

function firstPage(html: string) {
  const callbacks = /AF_initDataCallback\(\s*\{[^{}]*\bdata\s*:\s*(\[.*?\])\s*,\s*sideChannel\s*:/gs
  for (const [, payload] of html.matchAll(callbacks)) {
    try {
      const result = page(JSON.parse(payload!))
      if (result) return result
    } catch {
      // Other callbacks on the page may carry non-JSON data.
    }
  }
}

async function batch(rpc: 'snAcKc' | 'fDcn4b', requests: unknown[][], transport: Transport) {
  const endpoint = `https://photos.google.com/_/PhotosUi/data/batchexecute?rpcids=${rpc}`
  const calls = requests.map((args, i) => [rpc, JSON.stringify(args), null, String(i)])
  const body = new URLSearchParams({ 'f.req': JSON.stringify([calls]) })
  const response = await transport(endpoint, body.toString())
  const results: unknown[] = []
  // The response starts with an anti-XSSI line and can contain length-prefixed batches.
  for (const line of response.split('\n')) {
    if (!line.startsWith('[[')) continue
    const frames: unknown = JSON.parse(line)
    if (!Array.isArray(frames)) continue
    for (const frame of frames) {
      if (frame?.[0] === 'wrb.fr' && frame[1] === rpc && typeof frame[2] === 'string') {
        results.push(JSON.parse(frame[2]))
      }
    }
  }
  return results
}

export async function readAlbum(
  link: string,
  transport: Transport,
  onPage?: (album: Album) => void,
): Promise<Album> {
  if (!isAlbumLink(link)) throw new Error('Paste a shared Google Photos album link.')
  let html: string
  try {
    html = await transport(link.trim())
  } catch {
    throw new Error('Couldn’t reach Google Photos. Check your connection and try again.')
  }
  const first = firstPage(html)
  if (!first) throw new Error('Can’t open this album. Check that link sharing is on in Google Photos.')

  const photos = new Map<string, Photo>()
  const visited = new Set<string>()
  let current = first
  while (true) {
    for (const item of current.photos) photos.set(item.id, item)
    const album = {
      id: first.id,
      title: first.title,
      photos: [...photos.values()],
      total: Math.max(first.total, photos.size),
    }
    onPage?.(album)
    const cursor = current.next
    if (!cursor || !first.key || visited.has(cursor) || visited.size >= 100) return album
    visited.add(cursor)
    const args = [first.id, cursor, 300, first.key]
    const [raw] = await batch('snAcKc', [args], transport).catch(() => [])
    const next = page(raw)
    if (!next || next.id !== first.id) return album
    current = next
  }
}

async function sharingKey(link: string, albumId: string, transport: Transport) {
  const url = new URL(link)
  if (url.hostname === 'photos.google.com') {
    const id = url.pathname.split('/').filter(Boolean).at(-1)
    return id === albumId ? url.searchParams.get('key') : null
  }
  const album = firstPage(await transport(link.trim()))
  return album?.id === albumId ? album.key : null
}

function placeName(label: unknown) {
  if (typeof label !== 'string') return ''
  const parts = label
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length < 3) return parts.join(', ')
  const city = /\bDistrict$/i.test(parts[0]!) ? parts[1] : parts[0]
  return `${city}, ${parts.at(-1)}`
}

function details(data: unknown) {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return
  const [row] = data
  const id = row[0]
  if (typeof id !== 'string' || row.length < 14) return
  // Keep the city and state/country from the public Info pane. Discard exact coordinates.
  const place = placeName(row[13]?.[2]?.[0]?.[1]?.[0]?.[0])
  const caption = typeof row[1] === 'string' && row[1].trim()
  const filenameStem =
    typeof row[2] === 'string' ? row[2].replace(/\.[^.]+$/, '').toLowerCase() : undefined
  return { id, place, ...(caption && { caption }), ...(filenameStem && { filenameStem }) }
}

export async function enrichPlaces(
  album: Album,
  link: string,
  transport: Transport,
  onProgress?: (snapshot: Album) => void,
): Promise<Album> {
  // Empty place means Google had no location. Undefined means this item still needs a lookup.
  const pending = album.photos.filter((item) => item.place === undefined)
  if (!pending.length || !isAlbumLink(link)) return album
  const key = await sharingKey(link, album.id, transport).catch(() => null)
  if (!key) return album
  let snapshot = album
  const size = 200
  for (let i = 0; i < pending.length; i += size) {
    const items = pending.slice(i, i + size)
    const requests = items.map((item) => [item.id, null, key, null, null, [2]])
    const results = await batch('fDcn4b', requests, transport).catch(() => [])
    const updates = new Map<string, Photo>()
    const byId = new Map(items.map((item) => [item.id, item]))
    for (const data of results) {
      const info = details(data)
      if (!info) continue
      const item = byId.get(info.id)
      if (item) updates.set(item.id, { ...item, ...info })
    }
    if (!updates.size) break
    snapshot = { ...snapshot, photos: snapshot.photos.map((item) => updates.get(item.id) ?? item) }
    onProgress?.(snapshot)
  }
  return snapshot
}
