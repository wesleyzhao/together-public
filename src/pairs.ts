type Entry = { space: string; day: string; author: 0 | 1; text: string }
export type Slots<T> = [T?, T?]

// The journal has already resolved conflicting writes. Use each author's
// recorded local day, never the arrival time or the viewer's time zone.
export function pairsByDay<T extends Entry>(entries: readonly T[], space: string, day: string) {
  const days = new Map<string, Slots<T>>()
  for (const entry of entries) {
    if (entry.space !== space || entry.day > day || !entry.text) continue
    const slots: Slots<T> = days.get(entry.day) ?? []
    slots[entry.author] = entry
    days.set(entry.day, slots)
  }

  // Today's partial slots let each app indicate who's ready. History only
  // contains completed days, ordered newest first with profile 0 first.
  const today: Slots<T> = days.get(day) ?? []
  const history: [string, [T, T]][] = []
  for (const [date, [first, second]] of days) {
    if (date < day && first && second) history.push([date, [first, second]])
  }
  history.sort(([a], [b]) => b.localeCompare(a))
  return { today, history }
}
