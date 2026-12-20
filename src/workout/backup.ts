import { program, setCount } from './plan'
import { validateLog, type Log } from './storage'

// Includes room for both complete 16-week plans, with a full note on every session.
export const maxBackupBytes = 1024 * 1024
const format = 'together-workouts'
const version = 1

function requireValid(ok: boolean) {
  if (!ok) throw new Error('Invalid workout backup')
}

function fields(value: object, allowed: string[]) {
  requireValid(
    !!value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => allowed.includes(k)),
  )
}

// Current fields can contain an unfinished decimal while the person is typing.
function weight(value: string) {
  return value.length <= 7 && /^\d*\.?\d*$/.test(value)
}

function validDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const time = Date.parse(date)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date
}

export function readBackup(json: string): Log {
  requireValid(new TextEncoder().encode(json).length <= maxBackupBytes)
  const file = JSON.parse(json)
  fields(file, ['format', 'version', 'log'])
  requireValid(file.format === format && file.version === version)
  fields(file.log, ['week', 'day', 'lighter', 'unit', 'seconds', 'maxes', 'sessions'])
  const log = validateLog({ ...file.log, until: 0 })
  for (const [name, value] of Object.entries(log.maxes)) {
    requireValid(/^(clean|cleanpull|squat|bench|deadlift)\.(kg|lb)$/.test(name) && weight(value))
  }
  for (const [id, session] of Object.entries(log.sessions)) {
    const match = /^(full|scaled)\.([1-9]|1[0-6])\.([1-3])$/.exec(id)
    if (!match) throw new Error('Invalid workout session')
    const plan = program(Number(match[2]), Number(match[3]), match[1] === 'scaled')
    fields(session, ['sets', 'unit', 'note', 'date'])
    requireValid(!session.note || session.note.length <= 500)
    requireValid(!session.date || validDate(session.date))
    for (const [key, set] of Object.entries(session.sets)) {
      requireValid(/^(0|[1-9]\d?)\.(0|[1-9]\d?)$/.test(key))
      const [exercise, index] = key.split('.').map(Number)
      requireValid(!!plan[exercise] && index < setCount(plan[exercise]))
      fields(set, ['weight', 'reps', 'done'])
      requireValid(set.weight === undefined || weight(set.weight))
      requireValid(set.reps === undefined || /^\d{0,4}$/.test(set.reps))
    }
  }
  return log
}

export function makeBackup({ week, day, lighter, unit, seconds, maxes, sessions }: Log) {
  // Never serialize the profile, source album, social data or a running timer.
  // Validate nested fields before handing anything to the operating system.
  const json = JSON.stringify({
    format,
    version,
    log: { week, day, lighter, unit, seconds, maxes, sessions },
  })
  readBackup(json)
  return json
}
