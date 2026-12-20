import type { SessionStorage } from './practice'
import type { Space } from './catalog'
import type { Library } from './library'
import type { Social } from './social'

export type SpaceProps = {
  library: Pick<Library, 'viewer' | 'names' | 'sample' | 'practice'> & { album: { id: string } }
  storage?: SessionStorage
  onUnsavedChange?: (unsaved: boolean) => void
  social: {
    entries: Social['entries']
    publish: (day: string, text: string, promptVersion?: 2) => Promise<void>
  }
  day: string
}

export function spaceProps(space: Space, library: Library, social: Social, day: string): SpaceProps {
  const { viewer, names, sample, album } = library
  return {
    library: { viewer, names: [...names], sample, practice: library.practice, album: { id: album.id } },
    social: {
      entries: social.entries.filter((entry) => entry.space === space).map((entry) => ({ ...entry })),
      publish: (date, text, version) =>
        version === undefined
          ? social.publish(space, date, text)
          : social.publish(space, date, text, version),
    },
    day,
  }
}

export function localDay(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-')
}
