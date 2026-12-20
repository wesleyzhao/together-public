// Adapted from Sprint Lift Log. Only exercise prescriptions belong here.
import sprint from './sprint.json' with { type: 'json' }

export interface Exercise {
  name: string
  reps?: string[]
  rounds?: number
  total?: number
  max?: string
  percent?: string[]
  factor?: number
  cue?: string
  superset?: string
}

function scaled(e: Exercise): Exercise {
  const count = e.reps?.length ?? 1
  const sets = (name: string, reps: number, n = count): Exercise => ({
    name,
    reps: Array(n).fill(String(reps)),
  })
  if (e.max === 'clean') return sets('KB Swings', 12, Math.min(count, 5))
  if (e.max === 'cleanpull') return sets('Hip Thrusts', 10, 4)
  if (e.percent) {
    return {
      ...e,
      percent: e.percent.map((p) => String(Math.min(parseInt(p), 85))),
      reps: e.reps?.map((r, i) => {
        const p = parseInt(e.percent![i])
        if (p > 85 && r === '1') return '2'
        if (p >= 85 && r === 'AMAP') return '3'
        return r
      }),
    }
  }
  const reducedTotal = (factor: number) => Math.max(5, Math.round((e.total! / 5) * factor) * 5)
  if (e.name === '3 pos clean') return sets('Goblet Squat', 10)
  if (e.name === '4 way Neck') return sets('Glute Bridges', 15, 2)
  if (e.name.endsWith('Pull Ups') || e.name === 'Chin Ups') {
    const name = 'Assisted Pull Ups'
    return e.total ? { name, total: reducedTotal(0.5) } : sets(name, Math.min(8, Number(e.reps![0])))
  }
  if (e.name === 'Dips') {
    const name = 'Bench Dips'
    return e.total ? { name, total: reducedTotal(0.6) } : sets(name, 10)
  }
  if (e.name === 'Glute Ham Raises' || e.name === 'Glute Hams') return { ...e, name: 'Hamstring Curls' }
  if (e.total && e.name.endsWith('Abs')) return { ...e, total: reducedTotal(0.7) }
  if (e.name === 'BB Lunge') return { ...e, cue: 'use 35% bodyweight' }
  if (e.name === '3 way shoulder series') return { ...e, cue: 'warm-up, 2.5 lbs' }
  if (e.rounds)
    return {
      ...e,
      cue: [e.cue, 'Build up to the full count at your own pace'].filter(Boolean).join(' · '),
    }
  return e
}

export function program(week: number, day: number, lighter: boolean): Exercise[] {
  const dayPlan = sprint[week - 1][day - 1]
  return lighter ? dayPlan.map(scaled) : dayPlan
}

export const setCount = (e: Exercise) => e.reps?.length ?? e.rounds ?? 1

export function prescription(e: Exercise) {
  if (e.total) return e.total + ' reps in total'
  if (e.rounds) return e.rounds + (e.rounds === 1 ? ' round' : ' rounds')
  if (!e.reps) return 'Warm-up'
  const reps = e.reps.every((r) => r === e.reps![0]) ? ' × ' + e.reps[0] + ' reps' : ' sets'
  return e.reps.length + reps
}

// Use the low end of a prescribed range. Rounding is expressed in the
// selected unit, and the result remains an editable suggestion.
export function targetWeight(exercise: Exercise, set: number, max: string, unit: 'lb' | 'kg') {
  const percentage = exercise.percent?.[set]
  if (!percentage || !(Number(max) > 0)) return
  const step = unit === 'lb' ? 5 : 2.5
  const target = (Number(max) * (exercise.factor ?? 1) * parseInt(percentage)) / 100
  const rounded = Math.round(target / step) * step
  return rounded ? String(rounded) : undefined
}
