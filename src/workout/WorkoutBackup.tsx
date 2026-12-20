import { useRef, useState } from 'react'
import { Download, FileUp, FolderLock } from 'lucide-react'
import { feedback } from '../feedback'
import { native } from '../library'
import { Modal } from '../ui'
import { exportWorkout } from '../workoutExport'
import { makeBackup, maxBackupBytes, readBackup } from './backup'
import type { Log } from './storage'

function download(filename: string, json: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
}

type Props = {
  profile: string
  log: Log | null
  restore: (next: Log) => void
  unsaved: boolean
}

export function Backup(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className="wo-backup" onClick={() => setOpen(true)}>
        <FolderLock size={18} />
        Workout backups
      </button>
      {open && (
        <Modal title="Workout backups" close={() => setOpen(false)}>
          <BackupSheet {...props} />
        </Modal>
      )}
    </>
  )
}

function BackupSheet({ profile, log, restore, unsaved }: Props) {
  const [pending, setPending] = useState<Log>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const mounted = useRef<HTMLDivElement>(null)

  function fail(message: string) {
    setError(message)
    feedback('error')
  }

  async function save() {
    if (!log || busy) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const json = makeBackup(log)
      const filename = 'Together-Workouts-' + new Date().toISOString().slice(0, 10) + '.json'
      if (native) await exportWorkout({ filename, json })
      else download(filename, json)
      if (mounted.current)
        setNotice(native ? 'Export complete.' : 'Download requested. Check your downloads for the file.')
    } catch (err) {
      if (mounted.current && !(err instanceof Error && err.name === 'AbortError')) {
        fail('Couldn’t export this log. Your workout data is unchanged.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function preview(file: File) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (file.size > maxBackupBytes) throw new Error('Backup too large')
      setPending(readBackup(await file.text()))
    } catch {
      if (mounted.current)
        fail('Choose a valid Together workout backup (.json, up to 1 MB). Your log is unchanged.')
    } finally {
      setBusy(false)
    }
  }

  function confirm() {
    if (!pending) return
    try {
      restore(pending)
      setPending(undefined)
      setError('')
      setNotice('Workout log restored for ' + profile + '.')
      feedback('success')
    } catch {
      fail(
        'Couldn’t save this backup on the device. Your log is unchanged. Check available storage and try again.',
      )
    }
  }

  const count = pending ? Object.keys(pending.sessions).length : 0
  return (
    <div className="wo-backup-sheet" ref={mounted}>
      {pending ? (
        <>
          <h3>Replace the workout log for {profile}?</h3>
          <p>
            The backup has {count} saved {count === 1 ? 'session' : 'sessions'}. It opens at week{' '}
            {pending.week}, day {pending.day} of the {pending.lighter ? 'scaled' : 'full'} plan.
          </p>
          <p>
            This replaces both plans, notes, weights and settings on this device and stops the rest
            timer. The other profile and shared summaries stay unchanged.
          </p>
          {unsaved && (
            <p>
              <strong>This also discards your unsaved edits.</strong>
            </p>
          )}
          <button
            className="secondary"
            onClick={() => {
              setPending(undefined)
              setError('')
            }}
          >
            Cancel
          </button>
          <button className="wo-replace" onClick={confirm}>
            Replace workout log
          </button>
        </>
      ) : (
        <>
          <h3>{profile}’s workout log</h3>
          <p>
            Save both plans, sessions, weights, maxes and notes in one JSON file. Anyone with the file
            can read it. Keep it somewhere private.
          </p>
          {native && log && <p>Choose where to save the backup in Files.</p>}
          {unsaved && (
            <p>
              <strong>The backup includes your unsaved edits.</strong>
            </p>
          )}
          {log && (
            <button className="secondary" onClick={save} disabled={busy}>
              <Download size={18} />
              Export backup
            </button>
          )}
          <label className="import-file">
            <FileUp size={18} />
            Restore from file
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void preview(file)
              }}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}
