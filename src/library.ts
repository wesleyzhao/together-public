import { Capacitor, registerPlugin } from '@capacitor/core'
import { get, set, delMany } from 'idb-keyval'
import { journalKey } from './journal'
import { enrichPlaces, readAlbum, type Transport } from './google'
import { combineAlbums, setupLinks, type Source } from './collection'
import type { Album } from './model'

export const native = Capacitor.isNativePlatform()
export const bridge = registerPlugin<{
  prepareClip(options: { url: string }): Promise<{ path: string; id: string }>
  releaseClip(options: { id: string }): Promise<void>
  request(options: { url: string; body?: string }): Promise<{ data: string }>
}>('GooglePhotos')
const request: Transport = async (url, body) => (await bridge.request({ url, body })).data

export type Library = {
  sample?: boolean
  practice?: boolean
  album: Album
  sources: Source[]
  names: [string, string]
  viewer: 0 | 1
  updated: number
  avatar?: string
  opened: number
}
const key = 'together.library.1'
export function webStorageBlocked(error: unknown) {
  return !native && error instanceof DOMException && error.name === 'SecurityError'
}

export async function cachedLibrary() {
  let reading
  try {
    reading = get<Library & { link?: string }>(key)
  } catch (error) {
    // Browsers can deny access to indexedDB itself or throw synchronously on open.
    if (webStorageBlocked(error)) return 'blocked' as const
    throw error
  }
  // A failed read of an existing database must still stop startup.
  const saved = await reading
  if (!saved || saved.sources) return saved
  // Before multi-album support a preconfigured browser had only an empty link.
  // Import the configured sources once, preserving existing profile choices.
  if (!native && !saved.link) {
    const configured = await openAlbums('', () => {}).catch(() => null)
    if (configured && configured.album.id === saved.album.id) {
      const migrated = {
        ...saved,
        album: configured.album,
        sources: configured.sources,
        updated: configured.updated,
      }
      await storeLibrary(migrated).catch(() => undefined)
      return migrated
    }
  }
  return { ...saved, sources: [{ link: saved.link ?? '', album: saved.album }] }
}
export const storeLibrary = (data: Library) => set(key, data)
// Remove the library and its journal in the same IndexedDB transaction.
export const forgetLibrary = (id: string) => delMany([key, journalKey(id)])

export function namesFor(title: string): [string, string] {
  const names = title.split(/\s*(?:&|\+|\band\b|♥|❤️)\s*/i).map((name) => name.trim())
  return names.length === 2 && names.every((n) => n.length > 0 && n.length <= 32)
    ? [names[0], names[1]]
    : ['Person 1', 'Person 2']
}

type Progress = (message: string) => void

async function fetchSource(
  link: string,
  previous?: Source,
  progress?: Progress,
  force = false,
  slot = 0,
): Promise<(Album & { configuredCount?: number }) | null> {
  let album: Album
  if (native) {
    if (!link) return null
    album = await readAlbum(link, request, ({ photos, total }) =>
      progress?.(
        photos.length < total ? 'Loading ' + photos.length + ' of ' + total + '…' : 'Finding places…',
      ),
    )
    if (!force && previous?.album.id === album.id) {
      const known = new Map(previous.album.photos.map((p) => [p.id, p]))
      for (const item of album.photos) {
        const before = known.get(item.id)
        if (before)
          Object.assign(item, {
            place: before.place,
            caption: before.caption,
            filenameStem: before.filenameStem,
          })
      }
    }
    album = await enrichPlaces(album, link, request, (snapshot) =>
      progress?.(
        'Finding places · ' +
          snapshot.photos.filter((p) => p.place !== undefined).length +
          ' of ' +
          album.photos.length,
      ),
    )
  } else {
    const result = await fetch('/api/album', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link, refresh: !!previous, force, slot }),
      signal: AbortSignal.timeout(80_000),
    }).catch(() => {
      throw new Error('Couldn’t connect. Please try again.')
    })
    const data = await result.json()
    if (!result.ok) throw new Error(data?.error || 'Couldn’t open this album.')
    if (!data) return null
    album = data
  }
  if (!album.photos.length)
    throw new Error('This album is empty. Add photos in Google Photos and try again.')
  if (
    previous &&
    (album.id !== previous.album.id ||
      (album.photos.length < album.total && previous.album.photos.length > album.photos.length))
  )
    throw new Error('Refresh interrupted. Your last complete album is still here.')
  return album
}

export async function openAlbums(input: string, progress: Progress): Promise<Library | null> {
  const links = input ? setupLinks(input) : ['']
  const sources: Source[] = []
  for (let i = 0; i < links.length; i++) {
    const link = links[i]
    const describe = (message: string) =>
      progress((links.length > 1 ? 'Album ' + (i + 1) + ' of ' + links.length + ' · ' : '') + message)
    describe('Opening album…')
    const album = await fetchSource(link, undefined, describe, false, i)
    if (!album) {
      if (!i && !input) return null
      throw new Error('Couldn’t open an album. Check its shared link.')
    }
    if (i === 0 && !input && album.configuredCount)
      while (links.length < album.configuredCount) links.push('')
    if (!sources.some((item) => item.album.id === album.id))
      sources.push({ album, link, slot: link ? undefined : i })
  }
  const album = combineAlbums(sources)
  return {
    album,
    sources,
    names: namesFor(album.title),
    viewer: 0,
    opened: Date.now(),
    updated: Date.now(),
  }
}

export async function additionalSource(link: string, sources: Source[]): Promise<Source> {
  const [clean] = setupLinks(link)
  const duplicate = () => new Error('This album is already connected.')
  if (sources.some((s) => s.link === clean)) throw duplicate()
  const album = await fetchSource(clean)
  if (!album) throw new Error('Couldn’t open this album. Check the shared link.')
  if (sources.some((s) => s.album.id === album.id)) throw duplicate()
  return { link: clean, album }
}

export async function refreshSources(current: Source[], force: boolean) {
  async function reload(source: Source) {
    try {
      const album = await fetchSource(source.link, source, undefined, force, source.slot)
      if (!album) throw new Error('Album unavailable. Check the link.')
      return { source: { ...source, album }, error: '' }
    } catch (error) {
      return {
        source,
        error:
          (current.length > 1 ? source.album.title + ' · ' : '') +
          (error instanceof Error ? error.message : 'Refresh failed.'),
      }
    }
  }
  const results = []
  for (let i = 0; i < current.length; i += 2) {
    results.push(...(await Promise.all(current.slice(i, i + 2).map(reload))))
  }
  return {
    sources: results.map((r) => r.source),
    error: results
      .map((r) => r.error)
      .filter(Boolean)
      .join(' '),
  }
}

export function preference(name: string, value?: string | null) {
  try {
    if (value === undefined) return localStorage.getItem('together.' + name)
    if (value === null) localStorage.removeItem('together.' + name)
    else localStorage.setItem('together.' + name, value)
  } catch {
    // The feed can still run in memory in browsers with storage disabled.
  }
  return null
}
