import { apps, type Space } from './catalog'
import { preference } from './library'

type Selection<Id extends string> = { id: Id; enabled: boolean }
export type AppLayout = Selection<Space>[]
const layoutKey = (album: string, viewer: number) => 'apps.v1.' + album + '.' + viewer
const legacyKey = (album: string, viewer: number) => 'hidden.' + album + '.' + viewer

// Keep the position of hidden apps. New modules use their own inclusion policy
// and retired IDs never become launch targets.
export function reconcileLayout<Id extends string>(
  catalog: readonly { id: Id; defaultIncluded: boolean }[],
  raw: string | null,
  hidden: string | null,
): Selection<Id>[] {
  const remaining = new Map(catalog.map((app) => [app.id, app]))
  if (remaining.size !== catalog.length || remaining.has('photos' as Id))
    throw new Error('Each app needs a unique ID. Photos is reserved.')
  const rows: Selection<Id>[] = []
  let saved: unknown
  try {
    saved = JSON.parse(raw ?? 'null')
  } catch {
    /* Recover from interrupted writes. */
  }
  if (Array.isArray(saved)) {
    for (const row of saved) {
      if (typeof row?.enabled === 'boolean' && remaining.delete(row.id))
        rows.push({ id: row.id, enabled: row.enabled })
    }
  }
  const excluded = new Set(Array.isArray(saved) ? [] : hidden?.split(','))
  for (const { id, defaultIncluded } of remaining.values())
    rows.push({ id, enabled: defaultIncluded && !excluded.has(id) })
  return rows
}

export function readAppLayout(
  album: string,
  viewer: number,
  read: (key: string) => string | null = preference,
) {
  return reconcileLayout(apps, read(layoutKey(album, viewer)), read(legacyKey(album, viewer)))
}

export function saveAppLayout(
  album: string,
  viewer: number,
  rows: AppLayout,
  write: (key: string, value?: string) => string | null = preference,
) {
  const key = layoutKey(album, viewer)
  const value = JSON.stringify(rows)
  write(key, value)
  return write(key) === value
}

export function forgetAppLayout(album: string) {
  for (const viewer of [0, 1]) {
    preference(layoutKey(album, viewer), null)
    preference(legacyKey(album, viewer), null)
  }
}
