type DailyEntry = { space: string; day: string; author: 0 | 1; text: string; at: number }
export type Pair = [DailyEntry?, DailyEntry?]

export function dailyPairs(entries: readonly DailyEntry[], day: string) {
  const days = new Map<string, Pair>()
  for (const entry of entries) {
    if (entry.space !== 'daily' || entry.day > day) continue
    const pair = days.get(entry.day) ?? []
    pair[entry.author] = entry
    days.set(entry.day, pair)
  }
  const today: Pair = days.get(day) ?? []
  const history = [...days]
    .filter(([date, pair]) => date !== day && pair[0] && pair[1])
    .sort(([a], [b]) => b.localeCompare(a))
  return { today, history }
}

// Center-crop to the same portrait frame shown in the preview.
export function crop(width: number, height: number) {
  const w = Math.min(width, height * 0.75)
  const h = w / 0.75
  return { x: (width - w) / 2, y: (height - h) / 2, w, h }
}

export async function preparePhoto(file: File) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Choose a photo from your camera or library.')
  }
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { x, y, w, h } = crop(image.naturalWidth, image.naturalHeight)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error()

    // Re-encoding only the visible pixels drops EXIF/location metadata. Leave
    // headroom for the JSON envelope in a 16 KiB TogetherEvent record.
    for (const width of [300, 228, 156, 108]) {
      canvas.width = width
      canvas.height = (width * 4) / 3
      context.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.85, 0.66, 0.5, 0.35]) {
        const jpeg = canvas.toDataURL('image/jpeg', quality)
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= 15_000) return jpeg
      }
    }
    throw new Error()
  } catch {
    throw new Error('Couldn’t prepare this photo. Try a different shot or a JPEG.')
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}
