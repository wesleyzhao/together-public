import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeBackup, readBackup, maxBackupBytes } from '../src/workout/backup.ts'
import { program, prescription, setCount, targetWeight } from '../src/workout/plan.ts'
import {
  weeks,
  emptyLog,
  readLog,
  writeLog,
  forgetWorkouts,
  sessionId,
  summary,
  workoutKey,
} from '../src/workout/storage.ts'

test('both programs cover all 48 days, with no personal log records', () => {
  assert.equal(weeks, 16)
  let exercises = 0
  for (let week = 1; week <= weeks; week++) {
    for (let day = 1; day <= 3; day++) {
      const full = program(week, day, false)
      const scaled = program(week, day, true)
      assert.ok(full.length)
      assert.equal(full.length, scaled.length)
      exercises += full.length
      for (const e of [...full, ...scaled]) {
        assert.ok(Number.isInteger(setCount(e)) && setCount(e) > 0)
        assert.ok(prescription(e))
        assert.doesNotMatch(JSON.stringify(e), /NaN|"(log|note|done|date|weight|author)":/)
        if (e.percent) assert.equal(e.percent.length, e.reps?.length)
      }
      for (const e of scaled) {
        assert.ok(!e.percent?.some((p) => Number(p) > 85 || !Number(p)))
      }
    }
  }
  assert.equal(exercises, 465)
})

test('scaled substitutions do not modify the original plan', () => {
  const lighter = program(1, 1, true)
  assert.equal(lighter[2].name, 'KB Swings')
  assert.equal(prescription(lighter[2]), '5 × 12 reps')
  assert.equal(program(1, 1, false)[2].name, 'Cleans')
  assert.equal(program(1, 3, true)[2].name, 'Hip Thrusts')
  assert.equal(lighter.at(-1)?.total, 125)
})

test('separate profile, plan and album logs persist, and forgetting an album clears only its two profiles', () => {
  const map = new Map<string, string>()
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => {
      map.delete(key)
    },
  }
  const key = workoutKey('album', 0)
  const log = emptyLog()
  const id = sessionId(log)
  log.sessions[id] = {
    sets: { '2.0': { weight: '55', reps: '10', done: true } },
    note: 'My note',
    date: '2025-06-15',
    unit: 'kg',
  }
  log.until = 1786789200000
  map.set(key, JSON.stringify(log))
  assert.deepEqual(readLog(key, storage), log)
  assert.deepEqual(readLog(workoutKey('album', 1), storage), emptyLog())
  assert.notEqual(id, sessionId({ ...log, lighter: true }))
  assert.notEqual(id, sessionId({ ...log, day: 2 }))
  map.set(workoutKey('album', 1), JSON.stringify(log))
  map.set(workoutKey('other', 1), JSON.stringify(log))
  forgetWorkouts('album', storage)
  assert.deepEqual([...map.keys()], [workoutKey('other', 1)])
  assert.equal(summary(1, 2, 3, 10), 'Week 1 · Day 2 · 3 of 10 sets complete')
})

test('invalid logs cannot overwrite session history on open', () => {
  for (const broken of [
    '{',
    '{"week":1}',
    JSON.stringify({ ...emptyLog(), sessions: { test: { sets: { a: { weight: {} } } } } }),
    JSON.stringify({ ...emptyLog(), week: 17 }),
  ]) {
    assert.throws(() => readLog('key', { getItem: () => broken }))
  }
})

test('max targets include percentage factors and round in the selected unit', () => {
  const clean = program(1, 1, false)[2]
  assert.equal(targetWeight(clean, 0, '153', 'lb'), '75')
  assert.equal(targetWeight(clean, 0, '153', 'kg'), '77.5')
  assert.equal(targetWeight(clean, 0, '', 'lb'), undefined)
  const front = program(1, 3, false).find((e) => e.name === 'Front Squat')!
  assert.equal(front.factor, 0.7)
  const percent = parseInt(front.percent![0])
  assert.equal(targetWeight(front, 0, '200', 'lb'), String(Math.round((1.4 * percent) / 5) * 5))
})

test('a versioned backup carries both plans and weights, never account or live timer data', () => {
  const source = {
    ...emptyLog(),
    until: 253402300799999,
    albumId: 'not-an-album',
    viewer: 0,
    name: 'not-a-name',
    entries: ['not-a-summary'],
  }
  source.maxes = { 'clean.lb': '135', 'bench.kg': '60.5' }
  source.sessions['full.1.1'] = {
    date: '2024-02-29',
    unit: 'lb',
    note: 'Felt great 🌱',
    sets: { '1.0': { weight: '50', reps: '5', done: true } },
  }
  source.sessions['scaled.16.3'] = {
    unit: 'kg',
    note: 'Still typing',
    sets: { '1.0': { weight: '2.', reps: '' } },
  }
  const json = makeBackup(source)
  assert.doesNotMatch(json, /not-a|viewer|album|entries|until|253402300799999/)
  const restored = readBackup(json)
  assert.deepEqual(restored, { ...emptyLog(), maxes: source.maxes, sessions: source.sessions })
  assert.equal(makeBackup(restored), json)
})

test('even both complete plans with long notes fit under the backup limit', () => {
  const log = emptyLog()
  for (let week = 1; week <= weeks; week++)
    for (const day of [1, 2, 3])
      for (const lighter of [false, true]) {
        const sets: Record<string, { weight: string; reps: string; done: boolean }> = {}
        program(week, day, lighter).forEach((exercise, i) => {
          for (let j = 0; j < setCount(exercise); j++)
            sets[i + '.' + j] = { weight: '1234.50', reps: '1000', done: true }
        })
        log.sessions[sessionId({ week, day, lighter })] = {
          date: '2026-12-01',
          unit: 'kg',
          note: '強'.repeat(500),
          sets,
        }
      }
  const json = makeBackup(log)
  assert.ok(Buffer.byteLength(json) < maxBackupBytes)
  assert.deepEqual(readBackup(json), log)
})

test('restore rejects unknown versions, invalid exercise references and malformed data', () => {
  const file = JSON.parse(makeBackup(emptyLog()))
  const session = { unit: 'lb', sets: { '1.0': { done: true } } }
  for (const data of [
    { ...file, version: 2 },
    { ...file, format: 'other' },
    { ...file, album: 'private' },
    ...[
      { week: 17 },
      { day: 0 },
      { lighter: 1 },
      { unit: 'unknown' },
      { seconds: 999 },
      { until: 15 },
      { maxes: { 'clean.lb': '-100' } },
      { maxes: { 'bad.kg': '25' } },
      { sessions: { 'scaled.1.4': session } },
      { sessions: { 'full.17.1': session } },
      ...[
        { note: 'x'.repeat(501) },
        { date: '2025-02-29' },
        { unit: 'bad' },
        { author: 0 },
        { sets: { '1.4': { done: true } } },
        { sets: { '80.0': { done: false } } },
        { sets: { '01.1': { done: true } } },
        { sets: { '1.0': { weight: 'infinite' } } },
        { sets: { '1.0': { reps: '-1' } } },
        { sets: { '1.0': { done: 1 } } },
        { sets: { '1.0': { weight: '1', metadata: {} } } },
        { sets: { '1.0': false } },
      ].map((patch) => ({ sessions: { 'full.1.1': { ...session, ...patch } } })),
    ].map((patch) => ({ ...file, log: { ...file.log, ...patch } })),
  ])
    assert.throws(() => readBackup(JSON.stringify(data)), JSON.stringify(data))
  assert.throws(() => readBackup('{'))
  assert.throws(() => readBackup(' '.repeat(maxBackupBytes) + JSON.stringify(file)))
  assert.throws(() => readBackup(JSON.stringify(file).replace('"maxes":{}', '"maxes":{"__proto__":{}}')))
})

test('failed write leaves old history untouched and the unsaved backup can be retried on one profile', () => {
  const saved = new Map<string, string>()
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => {
      saved.set(key, value)
    },
  }
  const a = workoutKey('album', 0),
    b = workoutKey('album', 1)
  writeLog(a, { ...emptyLog(), week: 3 }, storage)
  writeLog(b, { ...emptyLog(), week: 7 }, storage)
  const pending = { ...emptyLog(), week: 9 }
  const failed = {
    setItem() {
      throw new DOMException('full', 'QuotaExceededError')
    },
  }
  assert.throws(() => writeLog(a, pending, failed))
  assert.equal(readLog(a, storage).week, 3)
  const backup = makeBackup(pending)
  assert.throws(() => writeLog(a, readBackup(backup), failed))
  assert.equal(readLog(a, storage).week, 3)
  writeLog(a, readBackup(backup), storage)
  assert.equal(readLog(a, storage).week, 9)
  assert.equal(readLog(b, storage).week, 7)
})
