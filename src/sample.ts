import type { Library } from './library'

// These are bundled photographs, never remote requests. See docs/Sample.md.
const shots = [
  ['1516589178581-6cd7833ae3b2', 'Big Sur, California', 0, 'Us, just before the sun went down.'],
  ['1500534623283-312aade485b7', 'Big Sur, California', 0],
  ['1476514525535-07fb3b4ae5f1', 'Dolomites, Italy', 7, 'First boat out.'],
  ['1470770841072-f978cf4d019e', 'Dolomites, Italy', 7],
  ['1495474472287-4d71bcdd2085', 'Brooklyn, New York', 13, 'Sunday with our favorite third wheel ☕'],
  ['1499856871958-5b9627545d1a', 'Paris, France', 20, 'The long way back to the hotel.'],
  ['1502602898657-3e91760cbb34', 'Paris, France', 20],
  ['1500530855697-b586d89ba3ee', 'Nevada', 39, 'Windows down.'],
  ['1507525428034-b723cf961d3e', 'Maui, Hawaii', 66, 'We had the beach to ourselves.'],
  ['1518837695005-2083093ee35b', 'Maui, Hawaii', 66],
  ['1518621736915-f3b1c41bfd00', 'San Francisco, California', 85, 'Found this on my desk.'],
  ['1519677100203-a0e668c92439', 'Prague, Czechia', 110, 'One last morning here.'],
] as const

export function sampleLibrary(): Library {
  const opened = Date.now()
  const photos = shots.map(([id, place, days, caption], index) => ({
    id,
    url: '/sample/' + id + '.jpg',
    width: 960,
    height: 1152,
    place,
    caption,
    offset: 0,
    takenAt: Date.UTC(2025, 7, 24 - days, 18, index),
  }))
  const album = { id: '.sample', title: 'Sample album', photos, total: photos.length }
  return {
    album,
    sample: true,
    names: ['Ari', 'Kai'],
    viewer: 0,
    avatar: photos[0].id,
    sources: [],
    opened,
    updated: opened,
  }
}
