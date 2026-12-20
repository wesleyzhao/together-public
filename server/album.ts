import { enrichPlaces, isAlbumLink, readAlbum } from '../src/google'
import type { Album } from '../src/model'

export async function googleRequest(url: string, body?: string) {
  for (let n = 0; n < 4; n++) {
    if (
      body
        ? !/^https:\/\/photos\.google\.com\/_\/PhotosUi\/data\/batchexecute\?rpcids=(snAcKc|fDcn4b)$/.test(
            url,
          )
        : !isAlbumLink(url)
    )
      throw new Error('Invalid Google Photos address.')
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(25_000),
      ...(body
        ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }
        : {}),
    })
    const redirect = response.headers.get('location')
    if (!body && redirect && response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      url = new URL(redirect, url).href
      continue
    }
    if (!response.ok) throw new Error('Google Photos is unavailable.')
    return response.text()
  }
  throw new Error('Too many redirects.')
}

export async function fetchAlbum(link: string, previous?: Album) {
  const current = await readAlbum(link, googleRequest)
  if (previous?.id === current.id) {
    const known = new Map(previous.photos.map((p) => [p.id, p]))
    for (const photo of current.photos) {
      const item = known.get(photo.id)
      if (item)
        Object.assign(photo, {
          place: item.place,
          caption: item.caption,
          filenameStem: item.filenameStem,
        })
    }
  }
  return enrichPlaces(current, link, googleRequest)
}
