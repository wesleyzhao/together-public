import { lazy, type ComponentType } from 'react'
import type { SpaceProps } from './spaces'
import { forgetWorkouts } from './workout/storage'

export type App<Id extends string> = {
  id: Id
  title: string
  description: string
  art: string
  View: ComponentType<SpaceProps>
  defaultIncluded: boolean
  post?: { keep: 'first' | 'latest' | 'all'; validate: (text: string) => boolean | 'unsupported' }
  forgetLocal?: (albumId: string) => void | Promise<void>
}

export function isAppId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id) && id !== 'photos'
}

// IDs are persisted in both the layout and shared journal. Keep them stable.
function catalog<Id extends string>(apps: readonly App<Id>[]) {
  for (const { id } of apps) {
    if (!isAppId(id)) throw new Error('Invalid app ID')
  }
  if (new Set(apps.map((app) => app.id)).size !== apps.length) throw new Error('Duplicate app ID')
  return apps
}

export const apps = catalog([
  {
    id: 'daily',
    title: 'Daily',
    description: 'One photo each, every day',
    art: '/apps/daily.svg',
    View: lazy(() => import('./daily/Daily')),
    defaultIncluded: true,
    post: {
      keep: 'first',
      validate: (text) =>
        text.length <= 15000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(text),
    },
  },
  {
    id: 'connect',
    title: 'Connect',
    description: 'A question for the two of you',
    art: '/apps/connect.svg',
    View: lazy(() => import('./connect/Connect')),
    defaultIncluded: true,
    post: { keep: 'first', validate: (text) => text.length <= 800 },
  },
  {
    id: 'workout',
    title: 'Workouts',
    description: 'Your plan, sets and rest timer',
    art: '/apps/workout.svg',
    View: lazy(() => import('./workout/Workouts')),
    defaultIncluded: true,
    post: { keep: 'latest', validate: (text) => text.length <= 300 },
    forgetLocal: forgetWorkouts,
  },
])

export type Space = (typeof apps)[number]['id']
