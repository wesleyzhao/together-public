import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enrichPlaces, isAlbumLink, readAlbum, type Transport } from '../src/google'
import type { Album } from '../src/model'

const link = 'https://photos.google.com/share/example?pli=1&key=sample'
const short = 'https://photos.app.goo.gl/example'
const source = 'https://lh3.googleusercontent.com/pw/example'
const takenAt = Date.UTC(2025, 4, 5)
const offset = 19_800_000
const addedAt = takenAt + 8000

function item(id: string, video = false) {
  return [
    id,
    [source, 800, 600],
    takenAt,
    null,
    offset,
    addedAt,
    [],
    [],
    2,
    video ? { '146008172': [null, 2200] } : {},
  ]
}

function page(items: unknown[], token: string | null = null, total = items.length) {
  const meta: unknown[] = ['example', 'Days together']
  meta[19] = 'sample'
  meta[21] = total
  return [null, items, token, meta]
}

function html(data: unknown) {
  return `<script>AF_initDataCallback({key: 'ds:0', data:[], sideChannel:{}});</script>
    <script>AF_initDataCallback({key: 'ds:2', hash: '2', data:${JSON.stringify(data)}, sideChannel: {}});</script>`
}

function response(name: string, ...results: unknown[]) {
  const frames = results.map((data) => ['wrb.fr', name, JSON.stringify(data)])
  const chunk = JSON.stringify(frames)
  return `)]}'\n\n${chunk.length}\n${chunk}\n[["e",4,null]]`
}

function argumentsFrom(body: string): unknown[][] {
  const [calls] = JSON.parse(new URLSearchParams(body).get('f.req')!)
  return calls.map((call: string[]) => JSON.parse(call[1]))
}

test('only shared Google Photos albums reach the transport', async () => {
  assert.ok(isAlbumLink('  ' + short + '  '))
  assert.ok(isAlbumLink(link))
  let contacted = false
  for (const url of [
    'http://photos.google.com/share/a?key=x',
    'https://photos.google.com.bad.example/share/a?key=x',
    'https://example.org@photos.google.com/share/a?key=x',
    'https://photos.app.goo.gl:1234/album',
    'https://photos.google.com/share/album',
    'https://photos.google.com/album/a?key=x',
    'not a url',
  ]) {
    await assert.rejects(
      readAlbum(url, async () => {
        contacted = true
        return ''
      }),
    )
  }
  assert.equal(contacted, false)
})

test('paginates, preserves capture time and offsets, and stops on overlapping repeated pages', async () => {
  const snapshots: Album[] = []
  const calls: string[] = []
  const transport: Transport = async (url, body) => {
    calls.push(url)
    if (!body) return html(page([item('a')], 'next+', 2))
    assert.deepEqual(argumentsFrom(body), [['example', 'next+', 300, 'sample']])
    return response('snAcKc', page([item('a'), item('b', true)], 'next+', 2))
  }
  const album = await readAlbum(short, transport, (snapshot) => snapshots.push(snapshot))
  assert.deepEqual(calls, [
    short,
    'https://photos.google.com/_/PhotosUi/data/batchexecute?rpcids=snAcKc',
  ])
  assert.deepEqual(
    snapshots.map((a) => a.photos.length),
    [1, 2],
  )
  const photo = { id: 'a', url: source, width: 800, height: 600, takenAt, offset, addedAt }
  assert.deepEqual(album, {
    id: 'example',
    title: 'Days together',
    total: 2,
    photos: [photo, { ...photo, id: 'b', video: true }],
  })
})

test('discards malformed or off-domain records and retains the partial album after an outage', async () => {
  const album = await readAlbum(link, async (_, body) => {
    if (body) throw new Error('Interrupted')
    return html(
      page(
        [
          item('a'),
          null,
          ['b', [source, 800, 600], 'not a date'],
          ['c', ['https://lh3.googleusercontent.com.bad.example/img', 800, 600], takenAt],
        ],
        'next',
        20,
      ),
    )
  })
  assert.deepEqual(
    album.photos.map((p) => p.id),
    ['a'],
  )
  assert.equal(album.total, 20)
})

test('distinguishes empty, unavailable and malformed albums without leaking the link in errors', async () => {
  const empty = await readAlbum(link, async () => html(page([])))
  assert.equal(empty.photos.length, 0)
  await assert.rejects(readAlbum(link, async () => '<html>Sign in</html>'))
  await assert.rejects(readAlbum(link, async () => html(page([['unrecognized']]))))
  await assert.rejects(
    readAlbum(link, async () => {
      throw new Error(link)
    }),
    (error) => error instanceof Error && !error.message.includes('sample'),
  )
})

function detail(id: string, label?: string, caption = '') {
  const row: unknown[] = [id, caption]
  row[9] = [[12345678, -12345678]]
  row[13] = label ? [null, null, [[null, [[label, null, 1]]]]] : null
  return [row]
}

test('matches unordered details by media ID, retaining the city and caption without coordinates', async () => {
  const album = await readAlbum(short, async () => html(page([item('a'), item('b'), item('c')])))
  const enriched = await enrichPlaces(album, short, async (_, body) => {
    if (!body) return html(page([item('a')]))
    assert.equal(argumentsFrom(body).length, 3)
    return response(
      'fDcn4b',
      detail('b', 'Example District, Harbor City, Exampleland'),
      detail('outside', 'Elsewhere'),
      detail('c'),
      detail('a', 'Nice, Alpes-Maritimes, France', ' Sunset '),
    )
  })
  assert.deepEqual(
    enriched.photos.map((p) => p.place),
    ['Nice, France', 'Harbor City, Exampleland', ''],
  )
  assert.equal(enriched.photos[0].caption, 'Sunset')
  assert.equal(album.photos[0].place, undefined)
  assert.doesNotMatch(JSON.stringify(enriched), /12345678|Elsewhere/)
})

test('resumes interrupted metadata requests and skips items including confirmed missing locations', async () => {
  const rows = Array.from({ length: 250 }, (_, i) => item(String(i)))
  const album = await readAlbum(link, async () => html(page(rows)))
  const progress: Album[] = []
  const requested: string[] = []
  const lookup: Transport = async (_, body) => {
    const ids = argumentsFrom(body!).map((args) => String(args[0]))
    requested.push(...ids)
    return response('fDcn4b', ...ids.map((id) => detail(id)))
  }
  const partial = await enrichPlaces(
    album,
    link,
    async (url, body) => {
      if (progress.length) throw new Error('Connection lost')
      return lookup(url, body)
    },
    (a) => progress.push(a),
  )
  assert.equal(progress.length, 1)
  assert.ok(requested.length > 1 && requested.length < rows.length)
  const full = await enrichPlaces(partial, link, lookup)
  assert.ok(full.photos.every((item) => item.place === ''))
  assert.ok(progress[0].photos.some((item) => item.place === undefined))
  await enrichPlaces(full, short, lookup)
  assert.deepEqual(requested.sort(), rows.map((row) => String(row[0])).sort())
})
