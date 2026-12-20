import assert from 'node:assert/strict'
import { test } from 'node:test'
import { combineAlbums, setupLinks, type Source } from '../src/collection'
import type { Photo } from '../src/model'

const first: Photo = {
  id: 'original',
  url: '',
  width: 1200,
  height: 1600,
  offset: 0,
  takenAt: 1_700_000_123_456,
  filenameStem: 'img_22',
  contentKey: 'a'.repeat(27),
}
function source(id: string, photos: Photo[]): Source {
  return { link: '', album: { id, title: id, photos, total: photos.length } }
}

test('a setup file accepts shared links only and preserves the primary album', () => {
  const one = 'https://photos.app.goo.gl/a'
  const two = 'https://photos.google.com/share/second?key=example'
  assert.deepEqual(setupLinks(' ' + one + '\r\n' + two + '\n' + one + ' '), [one, two])
  assert.throws(() => setupLinks(one + '\nhttps://example.org/share/private'))
  assert.throws(() => setupLinks(''))
})

test('identical and re-encoded copies retain the first ID and gain missing metadata', () => {
  const primary = source('first', [first])
  const secondary = source('second', [
    { ...first, id: 'new-id', filenameStem: 'changed', place: 'Seattle, WA' },
    { ...first, id: 'different-extension', contentKey: 'b'.repeat(27), caption: 'hello' },
  ])
  const album = combineAlbums([primary, secondary])
  assert.equal(album.id, 'first')
  assert.equal(album.total, 1)
  assert.deepEqual(album.photos[0], {
    ...first,
    place: 'Seattle, WA',
    caption: 'hello',
    alternateIds: ['new-id', 'different-extension'],
  })
  assert.deepEqual(primary.album.photos, [first])
  assert.equal(primary.album.photos[0].caption, undefined)
})

test('retain bursts, same-size files with different names, and videos alongside stills', () => {
  const sample = { ...first, contentKey: undefined }
  const secondary = source('other', [
    { ...sample, id: 'burst', takenAt: sample.takenAt + 1 },
    { ...sample, id: 'video', video: true },
    { ...sample, id: 'new-name', filenameStem: 'img_23' },
    { ...sample, id: 'unknown', filenameStem: undefined },
    { ...sample, id: 'cropped', width: 300 },
  ])
  secondary.album.total += 3
  const album = combineAlbums([source('couple', [sample]), secondary])
  assert.equal(album.total, 9)
  assert.equal(album.photos.length, 6)
})
