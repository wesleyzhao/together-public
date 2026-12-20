import type { Album, Photo } from './model'
import { isAlbumLink } from './google'

export type Source = { album: Album; link: string; slot?: number }

export function setupLinks(input: string) {
  const links = [...new Set(input.trim().split(/\s+/))]
  if (!links.length || !links.every(isAlbumLink))
    throw new Error('Paste a shared Google Photos album link.')
  return links
}

export function combineAlbums(sources: Source[]): Album {
  const first = sources[0].album
  const byId = new Map<string, Photo>()
  const byContent = new Map<string, string>()
  const byCapture = new Map<string, string>()
  let missing = 0

  for (const { album } of sources) {
    missing += Math.max(0, album.total - album.photos.length)
    for (const photo of album.photos) {
      // A re-encoded copy can have a different Google ID and file extension.
      // Timestamp and dimensions alone also match distinct photos in a burst.
      const signature =
        photo.filenameStem &&
        JSON.stringify([photo.filenameStem, photo.takenAt, photo.width, photo.height, !!photo.video])
      const id =
        (photo.contentKey && byContent.get(photo.contentKey)) ||
        (signature && byCapture.get(signature)) ||
        photo.id
      if (photo.contentKey) byContent.set(photo.contentKey, id)
      if (signature) byCapture.set(signature, id)
      const original = byId.get(id)
      if (!original) byId.set(id, photo)
      else if (id !== photo.id) {
        byId.set(id, {
          ...original,
          place: original.place || photo.place,
          caption: original.caption || photo.caption,
          alternateIds: [...(original.alternateIds ?? []), photo.id],
        })
      }
    }
  }
  return { id: first.id, title: first.title, photos: [...byId.values()], total: byId.size + missing }
}
