import type { Order, Photo, Post, Story } from './model'

const hour = 3_600_000
const day = 24 * hour

export function captureDate(photo: Photo): Date {
  return new Date(photo.takenAt + photo.offset)
}

function captureDay(photo: Photo): number {
  return Math.floor((photo.takenAt + photo.offset) / day)
}

function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / day
}

function chronological(a: Photo, b: Photo): number {
  return a.takenAt - b.takenAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

function belongsTogether(shots: Photo[], next: Photo): boolean {
  const first = shots[0]
  const ratio = first.width / first.height / (next.width / next.height)
  return (
    shots.length < 6 &&
    captureDay(next) === captureDay(first) &&
    next.takenAt - first.takenAt <= 3 * hour &&
    next.takenAt - shots[shots.length - 1].takenAt <= 0.75 * hour &&
    ratio >= 0.8 &&
    ratio <= 1.25
  )
}

function shuffled<T>(items: T[], seed: number): T[] {
  const result = items.slice()
  let state = Math.imul(seed, 0x9e3779b1)
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const j = Math.floor((state / 2 ** 32) * (i + 1))
    const temp = result[i]
    result[i] = result[j]
    result[j] = temp
  }
  return result
}

function lastAddition(post: Post): number {
  return Math.max(...post.photos.map((p) => p.addedAt ?? p.takenAt))
}

export function timeSlot(date: Date) {
  return localDay(date) * 6 + Math.floor(date.getHours() / 4)
}

export function openingPost(posts: Post[]) {
  // On the first visit, feature a complete portrait series taken in early evening.
  if (posts.length < 12) return posts[0]
  const candidates = posts.filter((post) => {
    const first = post.photos[0]
    const hour = captureDate(first).getUTCHours()
    return (
      !!first.place &&
      first.height > first.width &&
      first.width / first.height >= 0.65 &&
      hour >= 16 &&
      hour < 20 &&
      post.photos.length >= 3
    )
  })
  return (
    candidates.sort(
      (a, b) => b.photos.length - a.photos.length || chronological(b.photos[0], a.photos[0]),
    )[0] ?? posts[0]
  )
}

function mix(posts: Post[], now: Date, shuffle: number): Post[] {
  if (posts.length < 2) return posts
  const slot = timeSlot(now)
  const seed = slot + shuffle * 1031
  if (posts.length <= 10) {
    const cycle = shuffled(posts, posts.length)
    const lead = cycle.splice((slot + shuffle) % posts.length, 1)
    return lead.concat(shuffled(cycle, seed))
  }
  const byAddition = posts.reverse().sort((a, b) => lastAddition(b) - lastAddition(a))
  const count = Math.ceil(posts.length / 5)
  const recent = shuffled(byAddition.slice(0, count), seed)
  const archive = shuffled(byAddition.slice(count), seed + 1)
  return recent.flatMap((post, i) => {
    const group = archive.slice(i * 4, i * 4 + 4)
    group.splice(seed & 1, 0, post)
    return group
  })
}

export function makePosts(photos: Photo[], order: Order, now: number, shuffle: number): Post[] {
  const posts: Post[] = []
  for (const photo of photos.slice().sort(chronological)) {
    const previous = posts[posts.length - 1]
    if (previous && belongsTogether(previous.photos, photo)) {
      previous.photos.push(photo)
    } else {
      posts.push({ id: photo.id, photos: [photo] })
    }
  }
  if (order === 'mix') return mix(posts, new Date(now), shuffle)
  return order === 'latest' ? posts.reverse() : posts
}

const monthName = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
const maxStories = 8
type StoryGroup = [title: string, photos: Photo[]]

function storyGroups(photos: Photo[], today: Date, seed: number, byDay: boolean): StoryGroup[] {
  const anniversary: Photo[] = []
  const cities = new Map<string, Photo[]>()
  const dates = new Map<string, Photo[]>()
  for (const photo of photos) {
    const date = captureDate(photo)
    const year = date.getUTCFullYear()
    if (
      year < today.getFullYear() &&
      date.getUTCMonth() === today.getMonth() &&
      date.getUTCDate() === today.getDate()
    ) {
      anniversary.push(photo)
      continue
    }
    const city = photo.place?.split(',')[0].trim()
    if (city) {
      const group = cities.get(city)
      if (!group) {
        cities.set(city, [photo])
        continue
      }
      if (!byDay || captureDay(group[0]) === captureDay(photo)) {
        group.push(photo)
        continue
      }
    }
    const month = monthName.format(date)
    const label = byDay
      ? `${month} ${date.getUTCDate()}, ’${String(year).slice(-2)}`
      : `${month} ${year}`
    const group = dates.get(label)
    if (group) group.push(photo)
    else dates.set(label, [photo])
  }
  const groups: StoryGroup[] = shuffled([...cities], seed)
  if (anniversary.length) groups.unshift(['On this day', anniversary])
  groups.push(...shuffled([...dates], seed))
  return groups
}

function storySlides(photos: Photo[], seed: number): Photo[] {
  const candidates = shuffled(photos, seed)
  const days = new Set<number>()
  const slides: Photo[] = []
  for (const photo of candidates) {
    const date = captureDay(photo)
    if (days.has(date)) continue
    days.add(date)
    slides.push(photo)
    if (slides.length === 5) break
  }
  if (slides.length < 5) {
    slides.push(...candidates.filter((p) => !slides.includes(p)).slice(0, 5 - slides.length))
  }
  return slides.sort(chronological)
}

export function makeStories(photos: Photo[], now: number): Story[] {
  const today = new Date(now)
  const seed = localDay(today)
  const shots = photos.slice().sort(chronological)
  let groups = storyGroups(shots, today, seed, false)
  if (groups.length < maxStories) groups = storyGroups(shuffled(shots, seed), today, seed, true)
  return groups.slice(0, maxStories).map(([title, group], index) => {
    const originals = group.filter((photo) => photo.width / photo.height >= 0.6)
    const photos = storySlides(originals.length ? originals : group, seed + index)
    return { id: `${seed}-${photos[0].id}`, title, photos }
  })
}
