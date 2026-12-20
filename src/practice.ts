import { sampleLibrary } from './sample'
import type { Space } from './catalog'

export type SessionStorage = Pick<Storage, 'getItem' | 'setItem'>
function memory(): SessionStorage {
  const values = new Map<string, string>()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value)
    },
  }
}

export function practiceLibrary() {
  const sample = sampleLibrary()
  return { ...sample, practice: true, album: { ...sample.album, id: '.practice' } }
}

// Owned by a single keyed App mount. Nothing is serialized or shared across sessions.
export function practiceStorage() {
  const apps = new Map<Space, SessionStorage>()
  const preferences = memory()
  return {
    activity: memory(),
    forApp(id: Space) {
      let store = apps.get(id)
      if (!store) {
        store = memory()
        apps.set(id, store)
      }
      return store
    },
    preference(key: string, value?: string) {
      if (value !== undefined) preferences.setItem(key, value)
      return preferences.getItem(key)
    },
  }
}

export type Practice = ReturnType<typeof practiceStorage>
