import { useState, useLayoutEffect, useRef } from 'react'
import {
  CalendarDays,
  Check,
  ChevronDown,
  Dumbbell,
  Play,
  Send,
  Timer,
  UsersRound,
  X,
} from 'lucide-react'
import { feedback, type Cue } from '../feedback'
import { native } from '../library'
import type { SpaceProps } from '../spaces'
import { targetWeight, program, prescription, setCount, type Exercise } from './plan'
import {
  weeks,
  readLog,
  writeLog,
  sessionId,
  summary,
  workoutKey,
  type Log,
  type Session,
  type SetLog,
} from './storage'
import { Movement } from './Movement'
import { Backup } from './WorkoutBackup'
import './workouts.css'

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function Rest({ log, save }: { log: Log; save: (patch: Partial<Log>, cue: Cue) => void }) {
  const [now, setNow] = useState(Date.now)
  const { until } = log
  const remaining = Math.max(0, Math.ceil((until - now) / 1000))
  const running = remaining > 0
  useLayoutEffect(() => {
    if (!running) return
    // Only a visible countdown crossing zero earns a cue. Restoring a saved
    // deadline or returning from the background just updates the display.
    let armed = !document.hidden && Date.now() < until
    function visibilityChanged() {
      const time = Date.now()
      armed = !document.hidden && time < until
      setNow(time)
    }
    const handle = window.setInterval(() => {
      const time = Date.now()
      setNow(time)
      if (armed && time >= until) {
        armed = false
        if (!document.hidden) feedback('success')
      }
    }, 250)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      window.clearInterval(handle)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [running, until])
  function start() {
    const now = Date.now()
    setNow(now)
    save({ until: now + log.seconds * 1000 }, 'tap')
  }

  return (
    <div className="wo-rest">
      {running && (
        <span
          className="wo-countdown"
          aria-hidden
          style={{ transform: 'scaleX(' + Math.min(1, remaining / log.seconds) + ')' }}
        />
      )}
      <Timer size={24} />
      {running ? (
        <strong role="timer">{clock(remaining)}</strong>
      ) : (
        <>
          <label>
            <select
              aria-label="Rest duration"
              value={log.seconds}
              onChange={(e) => {
                const seconds = Number(e.target.value)
                if (seconds !== log.seconds) save({ seconds, until: 0 }, 'selection')
              }}
            >
              {[60, 90, 120, 180].map((value) => (
                <option key={value} value={value}>
                  {clock(value)}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
          {log.until > 0 && <small role="status">Rest over</small>}
        </>
      )}
      {running ? (
        <>
          <button className="wo-add" onClick={() => save({ until: log.until + 30000 }, 'tap')}>
            +30 s
          </button>
          <button onClick={() => save({ until: 0 }, 'tap')}>
            <X size={16} />
            End rest
          </button>
        </>
      ) : (
        <button onClick={start}>
          <Play fill="currentColor" size={13} />
          Start rest
        </button>
      )}
    </div>
  )
}

function tickLabel(name: string, done: boolean) {
  return (done ? 'Undo ' : 'Complete ') + name
}

type MoveProps = {
  exercise: Exercise
  index: number
  max: string
  setMax: (value: string) => void
  session: Session
  previous?: { session: Session; index: number }
  change: (id: string, patch: SetLog) => void
}

function Move({ exercise: e, index, session, previous, change, max, setMax }: MoveProps) {
  const [expanded, setExpanded] = useState(false)
  const row = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Make room for the inputs between the header and sticky rest timer.
    if (expanded) row.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded])
  const count = setCount(e)
  const ids = Array.from({ length: count }, (_, i) => index + '.' + i)
  const done = ids.filter((id) => session.sets[id]?.done).length
  const single = !e.reps && !e.total && !e.rounds
  const complete = done === count
  const previousSets =
    previous &&
    ids.flatMap((_, i) => {
      const set = previous.session.sets[previous.index + '.' + i]
      if (!set?.done || !set.weight) return []
      return [set.weight + (set.reps ? ' × ' + set.reps : '')]
    })
  const cue = [e.cue, e.superset && 'Superset with the ' + e.superset + ' exercise']
    .filter(Boolean)
    .join(' · ')

  return (
    <div className={'wo-move' + (complete ? ' wo-done' : '')} ref={row}>
      <button
        className="wo-title"
        aria-label={single ? tickLabel(e.name, complete) : e.name}
        aria-expanded={single ? undefined : expanded}
        aria-description={single ? undefined : done + ' of ' + count + ' sets complete'}
        aria-pressed={single ? complete : undefined}
        onClick={() => {
          if (single) return change(ids[0], { done: !complete })
          setExpanded(!expanded)
          feedback('selection')
        }}
      >
        <Movement exercise={e} />
        <span>
          <strong>{e.name}</strong>
          <small>{single ? (complete ? 'Complete' : 'Tap when complete') : prescription(e)}</small>
        </span>
        {!single && (
          <>
            <small className={done ? 'wo-count' : ''}>
              {complete ? <Check size={18} strokeWidth={3} /> : done + '/' + count}
            </small>
            <ChevronDown size={17} />
          </>
        )}
        {single && <span className="wo-check">{complete && <Check size={18} />}</span>}
      </button>
      {expanded && (
        <div className="wo-sets">
          {cue && <small>{cue}</small>}
          {e.max && (
            <label className="wo-max">
              <span>
                One-rep max · {e.max === 'cleanpull' ? 'clean pull' : e.max}
                <small>Targets round to {session.unit === 'lb' ? '5 lb' : '2.5 kg'}</small>
              </span>
              <input
                inputMode="decimal"
                placeholder={session.unit}
                maxLength={7}
                value={max}
                onChange={(ev) => {
                  const value = ev.target.value.replace(',', '.')
                  if (/^\d*\.?\d*$/.test(value)) setMax(value)
                }}
              />
            </label>
          )}
          {!!previousSets?.length && (
            <small>
              Last week ({previous?.session.unit}) · {previousSets.join(' / ')}
            </small>
          )}
          {!e.rounds && (
            <div className="wo-row wo-head">
              <span>Set</span>
              <span>Goal</span>
              <span>{session.unit}</span>
              <span>Reps</span>
              <span>Done</span>
            </div>
          )}
          {ids.map((id, i) => {
            const set = session.sets[id] ?? {}
            const label = e.name + ' set ' + (i + 1)
            const reps = e.reps?.[i] ?? e.total?.toString()
            const percent = e.percent?.[i]
            const suggestedReps = reps?.match(/^\d+/)?.[0]
            const lastWeek = previous?.session.sets[previous.index + '.' + i]
            const previousWeight =
              !percent && previous?.session.unit === session.unit && lastWeek?.done
                ? lastWeek.weight
                : undefined
            const lastSet = session.sets[ids[i - 1]]
            const suggestedWeight =
              (lastSet?.done && (!percent || percent === e.percent?.[i - 1])
                ? lastSet.weight
                : undefined) ||
              targetWeight(e, i, max, session.unit) ||
              previousWeight
            function toggle() {
              // Only completed sets become history. Record suggested values once,
              // so later edits to an earlier set cannot change a finished one.
              if (set.done || e.rounds) change(id, { done: !set.done })
              else
                change(id, {
                  done: true,
                  weight: set.weight ?? suggestedWeight ?? '',
                  reps: set.reps ?? suggestedReps ?? '',
                })
            }
            return (
              <div key={id} data-done={!!set.done} className={e.rounds ? 'wo-round' : 'wo-row'}>
                {e.rounds ? (
                  <span>Round {i + 1}</span>
                ) : (
                  <>
                    <span>{i + 1}</span>
                    <span>
                      {reps}
                      {percent && <small>{percent}%</small>}
                    </span>
                    <input
                      aria-label={label + ' weight'}
                      inputMode="decimal"
                      maxLength={7}
                      value={set.weight ?? ''}
                      placeholder={set.weight === undefined ? suggestedWeight || '–' : '–'}
                      onChange={(ev) => {
                        const value = ev.target.value.replace(',', '.')
                        if (/^\d*\.?\d*$/.test(value)) change(id, { weight: value })
                      }}
                    />
                    <input
                      aria-label={label + ' reps'}
                      inputMode="numeric"
                      maxLength={4}
                      value={set.reps ?? ''}
                      placeholder={set.reps === undefined ? (suggestedReps ?? '–') : '–'}
                      onChange={(ev) => {
                        if (/^\d*$/.test(ev.target.value)) change(id, { reps: ev.target.value })
                      }}
                    />
                  </>
                )}
                <button
                  className="wo-check"
                  onClick={toggle}
                  aria-label={tickLabel(label, !!set.done)}
                  aria-pressed={!!set.done}
                >
                  <Check size={18} strokeWidth={2.6} />
                </button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Together({ library, social, day, progress }: SpaceProps & { progress: string | null }) {
  const panel = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const entries = social.entries.filter((e) => e.day === day)
  const current = entries.find((e) => e.author === library.viewer)
  const disclosure = library.practice
    ? 'Practice stays on this device until you exit.'
    : library.sample
      ? 'Only the two sample profiles on this device will see the summary.'
      : native
        ? 'Only this summary will sync with your current or future iCloud partner.'
        : 'Both profiles in this browser can see the summary.'
  async function share() {
    if (!progress || busy) return
    setBusy(true)
    setFailed(false)
    try {
      await social.publish(day, progress)
      if (panel.current) feedback('success')
    } catch {
      if (panel.current) feedback('error')
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section ref={panel} className="wo-share">
      <h3>
        <UsersRound size={19} />
        Shared today
      </h3>
      {entries.map((e) => (
        <p key={e.author}>
          <strong>{library.names[e.author]}</strong> {e.text}
        </p>
      ))}
      {progress !== current?.text && (
        <>
          {progress && <p>{progress}</p>}
          <small>
            {progress ? disclosure : 'Complete a set to share a summary. Your log stays on this device.'}
          </small>
          <button onClick={share} disabled={busy || !progress}>
            <Send size={16} />
            {busy ? 'Sharing…' : current ? 'Update progress' : 'Share progress'}
          </button>
        </>
      )}
      {failed && <small role="alert">Couldn’t share your progress. Try again.</small>}
    </section>
  )
}

function Tracker(props: SpaceProps & { storageKey: string }) {
  const [log, setLog] = useState(() => {
    try {
      return readLog(props.storageKey, props.storage)
    } catch {
      return null
    }
  })
  const [error, setError] = useState(false)
  const { onUnsavedChange } = props
  useLayoutEffect(() => {
    if (!error || !onUnsavedChange) return
    onUnsavedChange(true)
    return () => onUnsavedChange(false)
  }, [error, onUnsavedChange])
  const backup = !props.library.practice && (
    <Backup
      profile={props.library.names[props.library.viewer]}
      log={log}
      unsaved={error}
      restore={(next) => {
        // Keep even unsaved edits intact unless the entire restore commits.
        writeLog(props.storageKey, next, props.storage)
        setLog(next)
        setError(false)
      }}
    />
  )
  if (!log)
    return (
      <div className="wo">
        <p role="alert">Couldn’t open this workout log. The saved copy is unchanged.</p>
        {backup}
      </div>
    )

  const { week, day, lighter, sessions } = log
  const id = sessionId(log)
  const session: Session = sessions[id] ?? { sets: {}, unit: log.unit }
  const plan = program(week, day, lighter)
  const count = plan.reduce((total, e) => total + setCount(e), 0)
  const done = Object.values(session.sets).filter((s) => s.done).length
  const finished = plan.filter((e, i) =>
    Array.from({ length: setCount(e) }, (_, j) => session.sets[i + '.' + j]?.done).every(Boolean),
  ).length
  const last = week > 1 ? sessions[sessionId({ week: week - 1, day, lighter })] : undefined
  const previous = last && program(week - 1, day, lighter)

  function save(patch: Partial<Log>, cue?: Cue) {
    if (!log) return
    const next = { ...log, ...patch }
    setLog(next)
    try {
      writeLog(props.storageKey, next, props.storage)
      setError(false)
    } catch {
      setError(true)
      if (cue && !error) feedback('error')
      return
    }
    if (cue) feedback(cue)
  }

  function update(patch: Partial<Session>, cue?: Cue) {
    const next = { ...session, date: session.date ?? props.day, ...patch }
    save({ sessions: { ...sessions, [id]: next }, unit: next.unit }, cue)
  }

  function mark(key: string, patch: SetLog) {
    // A final set uses one success cue in place of the normal impact.
    let cue: Cue | undefined
    if (patch.done) cue = done + 1 === count ? 'success' : 'impact'
    else if (patch.done === false) cue = 'selection'
    update({ sets: { ...session.sets, [key]: { ...session.sets[key], ...patch } } }, cue)
  }

  return (
    <div className="wo">
      <div className="wo-program">
        <svg className="wo-lanes" aria-hidden viewBox="0 0 360 184" preserveAspectRatio="xMidYMid slice">
          {Array.from({ length: 8 }, (_, n) => (
            <path
              key={n}
              transform={'translate(' + n * 10 + ' 0)'}
              d="M50 220 Q120 135 150 87 T240 -24"
            />
          ))}
        </svg>
        <div className="wo-heading">
          <div>
            <small>
              <Dumbbell size={16} />
              Sprint Football
            </small>
            <label>
              <select
                aria-label="Week"
                value={week}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  if (next !== week) save({ week: next }, 'selection')
                }}
              >
                {Array.from({ length: weeks }, (_, i) => (
                  <option key={i} value={i + 1}>
                    Week {i + 1}
                  </option>
                ))}
              </select>
              <ChevronDown size={20} strokeWidth={2.6} />
            </label>
            <p>
              {finished === plan.length
                ? 'Session complete'
                : finished + ' of ' + plan.length + ' exercises complete'}
            </p>
          </div>
          <div
            className="wo-ring"
            role="progressbar"
            aria-label="Sets complete"
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={count}
          >
            <svg viewBox="0 0 100 100" aria-hidden>
              <circle
                className="wo-ticks"
                cx="50"
                cy="50"
                r="48"
                pathLength="120"
                strokeDasharray=".6 1.4"
              />
              <circle cx="50" cy="50" r="40" />
              <circle
                className="wo-sweep"
                cx="50"
                cy="50"
                r="40"
                strokeLinecap={done ? 'round' : 'butt'}
                strokeDasharray={(2 * Math.PI * 40 * done) / count + ' 252'}
              />
            </svg>
            <strong>
              {done}
              <span>/{count}</span>
            </strong>
            <small>sets</small>
          </div>
        </div>
        <div className="wo-days">
          {[1, 2, 3].map((n) => (
            <button
              key={n}
              aria-pressed={day === n}
              onClick={() => {
                if (day !== n) save({ day: n }, 'selection')
              }}
            >
              Day {n}
            </button>
          ))}
        </div>
      </div>

      <div className="wo-options">
        <div>
          <button
            aria-pressed={!lighter}
            onClick={() => {
              if (lighter) save({ lighter: false }, 'selection')
            }}
          >
            Full
          </button>
          <button
            aria-pressed={lighter}
            onClick={() => {
              if (!lighter) save({ lighter: true }, 'selection')
            }}
          >
            Scaled
          </button>
        </div>
        <label>
          <select
            aria-label="Session weight unit"
            value={session.unit}
            onChange={(e) => {
              const unit = e.target.value as 'kg' | 'lb'
              if (unit !== session.unit) update({ unit }, 'selection')
            }}
          >
            <option>lb</option>
            <option>kg</option>
          </select>
          <ChevronDown size={15} />
        </label>
      </div>
      {lighter && <small>Lower intensity with exercise swaps. Each plan has a separate log.</small>}
      <div className="wo-list">
        {plan.map((exercise, i) => {
          const maxId = exercise.max + '.' + session.unit
          const match = previous?.findIndex((e) => e.name === exercise.name) ?? -1
          return (
            <Move
              key={id + '.' + i}
              exercise={exercise}
              max={log.maxes[maxId] ?? ''}
              setMax={(value) => save({ maxes: { ...log.maxes, [maxId]: value } })}
              index={i}
              session={session}
              change={mark}
              previous={last && match !== -1 ? { session: last, index: match } : undefined}
            />
          )
        })}
      </div>
      <div className="wo-notes">
        <label>
          <span>
            <CalendarDays size={18} />
            Session date
          </span>
          <input
            type="date"
            value={session.date ?? props.day}
            onChange={(e) => update({ date: e.target.value }, 'selection')}
          />
        </label>
        <input
          aria-label="Session notes"
          value={session.note ?? ''}
          maxLength={500}
          placeholder="How did it feel?"
          onChange={(e) => update({ note: e.target.value })}
        />
        <small>
          {props.library.practice
            ? 'Practice stays on this device until you exit.'
            : props.library.sample
              ? 'Sample logs stay here until you connect an album or reset the sample.'
              : 'Logs and notes stay on this device unless you export them.'}{' '}
          Changing units doesn’t convert weights.
        </small>
      </div>
      <Together {...props} progress={done ? summary(week, day, done, count) : null} />
      <div className={error ? 'wo-unsaved' : undefined}>
        {error && (
          <>
            <p role="alert">Unsaved edits. Retry or export a backup before leaving.</p>
            <button onClick={() => save({}, 'success')}>Retry save</button>
          </>
        )}
        {backup}
      </div>
      <Rest log={log} save={save} />
    </div>
  )
}

export default function Workouts(props: SpaceProps) {
  const key = workoutKey(props.library.album.id, props.library.viewer)
  return <Tracker {...props} key={key} storageKey={key} />
}
