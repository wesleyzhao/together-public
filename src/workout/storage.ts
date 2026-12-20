// Keep the plan data out of the initial feed bundle. Only the workout space needs it.
export const weeks = 16

export type SetLog = { weight?: string; reps?: string; done?: boolean }
export type Session = { sets: Record<string, SetLog>; note?: string; date?: string; unit: 'lb' | 'kg' }
export type Log = {
  week: number
  day: number
  lighter: boolean
  maxes: Record<string, string>
  sessions: Record<string, Session>
  until: number
  seconds: number
  unit: 'lb' | 'kg'
}

export const emptyLog = (): Log => ({
  week: 1,
  day: 1,
  lighter: false,
  maxes: {},
  sessions: {},
  until: 0,
  seconds: 120,
  unit: 'lb',
})
export const sessionId = (log: Pick<Log, 'week' | 'day' | 'lighter'>) =>
  [log.lighter ? 'scaled' : 'full', log.week, log.day].join('.')
export const workoutKey = (albumId: string, viewer: 0 | 1) =>
  'together.workouts.v1.' + albumId + '.' + viewer

// Fail closed on a corrupt log. Opening a workout must never replace an unreadable session.
export function readLog(key: string, storage: Pick<Storage, 'getItem'> = localStorage): Log {
  const value = storage.getItem(key)
  if (value === null) return emptyLog()
  return validateLog(JSON.parse(value))
}

export function writeLog(key: string, log: Log, storage: Pick<Storage, 'setItem'> = localStorage) {
  // A single replacement is atomic even when the device has run out of space.
  storage.setItem(key, JSON.stringify(log))
}

export function validateLog(data: Log): Log {
  const validText = (s: unknown) => s === undefined || typeof s === 'string'
  if (
    !Number.isInteger(data.week) ||
    data.week < 1 ||
    data.week > weeks ||
    ![1, 2, 3].includes(data.day) ||
    typeof data.lighter !== 'boolean' ||
    !Number.isFinite(data.until) ||
    ![60, 90, 120, 180].includes(data.seconds) ||
    !['kg', 'lb'].includes(data.unit) ||
    !data.maxes ||
    typeof data.maxes !== 'object' ||
    Array.isArray(data.maxes) ||
    !Object.values(data.maxes).every((m) => typeof m === 'string' && /^\d*\.?\d*$/.test(m)) ||
    !data.sessions ||
    typeof data.sessions !== 'object' ||
    Array.isArray(data.sessions) ||
    !Object.values(data.sessions).every(
      (s) =>
        validText(s.note) &&
        validText(s.date) &&
        ['lb', 'kg'].includes(s.unit) &&
        s.sets &&
        typeof s.sets === 'object' &&
        !Array.isArray(s.sets) &&
        Object.values(s.sets).every(
          (t) =>
            validText(t.weight) &&
            validText(t.reps) &&
            (t.done === undefined || typeof t.done === 'boolean'),
        ),
    )
  )
    throw new Error('Invalid workout log')
  return data
}

export function forgetWorkouts(albumId: string, storage: Pick<Storage, 'removeItem'> = localStorage) {
  storage.removeItem(workoutKey(albumId, 0))
  storage.removeItem(workoutKey(albumId, 1))
}

export function summary(week: number, day: number, done: number, count: number) {
  return 'Week ' + week + ' · Day ' + day + ' · ' + done + ' of ' + count + ' sets complete'
}
