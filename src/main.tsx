import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { App as NativeApp } from '@capacitor/app'
import { LoaderCircle, LockKeyhole, FileUp } from 'lucide-react'
import {
  cachedLibrary,
  forgetLibrary,
  openAlbums,
  additionalSource,
  refreshSources,
  native,
  preference,
  storeLibrary,
  webStorageBlocked,
  type Library,
} from './library'
import { practiceLibrary } from './practice'
import { sampleLibrary } from './sample'
import { apps } from './catalog'
import { forgetAppLayout } from './appLayout'
import { forgetSocial, resetBinding } from './social'
import { combineAlbums, type Source } from './collection'
import { Brand } from './ui'
import { App } from './App'
import '@fontsource/grand-hotel/latin-400.css'
import './style.css'

function Root() {
  const [library, setLibrary] = useState<Library>()
  const [readFailure, setReadFailure] = useState(false)
  const [practice, setPractice] = useState<Library>()
  const practicing = useRef(false)
  function togglePractice() {
    if (!practicing.current && working.current) return
    practicing.current = !practicing.current
    window.scrollTo(0, 0)
    setPractice(practicing.current ? practiceLibrary() : undefined)
  }
  const [setup, setSetup] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [storageNotice, setStorageNotice] = useState('')
  const [link, setLink] = useState('')
  const [pending, setPending] = useState('')
  const [choice, setChoice] = useState<Library>()
  const [now, setNow] = useState(Date.now)
  const latest = useRef<Library | undefined>(undefined)
  const working = useRef(false)
  const temporary = useRef(false)
  function update(value: Library) {
    latest.current = value
    setLibrary(value)
    if (temporary.current) return
    storeLibrary(value).catch(() => setError('Free up space to keep your album on this device.'))
  }
  function replaceSources(sources: Source[], updated?: number) {
    const current = latest.current
    if (!current) return
    const album = combineAlbums(sources)
    update({ ...current, album, sources, updated: updated ?? current.updated })
    return album
  }
  async function addAlbum(link: string) {
    if (!latest.current || working.current) throw new Error('Wait for the current refresh to finish.')
    const current = latest.current
    working.current = true
    setPending('Adding album…')
    try {
      const source = await additionalSource(link, current.sources)
      if (latest.current?.album.id === current.album.id) replaceSources([...current.sources, source])
    } finally {
      working.current = false
      setPending('')
    }
  }
  function removeAlbum(id: string) {
    const current = latest.current
    if (!current || current.album.id === id || working.current) return
    replaceSources(current.sources.filter((source) => source.album.id !== id))
    setError('')
  }
  async function refresh(force = false) {
    const current = latest.current
    if (working.current || !current) return
    if (current.sample) return current.album
    working.current = true
    setPending('Refreshing…')
    try {
      const { sources, error } = await refreshSources(current.sources, force)
      if (latest.current?.album.id === current.album.id) {
        const next = replaceSources(sources, error ? undefined : Date.now())
        setError(error)
        return error ? undefined : next
      }
    } finally {
      working.current = false
      setPending('')
    }
  }
  async function load(source: string) {
    if (working.current) return
    working.current = true
    setError('')
    setPending('Opening album…')
    try {
      const data = await openAlbums(source, setPending)
      if (data) {
        if (source) setChoice(data)
        else update(data)
      } else if (!source) showSample()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Album unavailable. Try again.')
    } finally {
      working.current = false
      setLoaded(true)
      setPending('')
    }
  }
  useEffect(() => {
    async function boot() {
      let saved: Library | undefined
      try {
        const result = await cachedLibrary()
        if (result === 'blocked') {
          temporary.current = true
          setStorageNotice('Browser storage is blocked. Album setup lasts only until you reload.')
        } else saved = result
      } catch {
        setReadFailure(true)
        return
      }
      if (saved) {
        setLibrary(saved)
        latest.current = saved
        setLoaded(true)
      }
      if (saved && Date.now() - saved.updated >= 1_800_000) void refresh()
      else if (!saved && !native && !preference('disconnected')) void load('')
      else {
        if (!saved && !preference('disconnected')) showSample()
        setLoaded(true)
      }
    }
    void boot()
    const resume = () => {
      if (document.hidden) return
      const current = latest.current
      setNow(Date.now())
      if (!practicing.current && current && Date.now() - current.updated >= 1_800_000) void refresh()
    }
    document.addEventListener('visibilitychange', resume)
    let timer: number
    function schedule() {
      const next = new Date()
      next.setHours(4 * (Math.floor(next.getHours() / 4) + 1), 0, 0, 0)
      timer = window.setTimeout(
        () => {
          resume()
          schedule()
        },
        Math.max(100, next.getTime() - Date.now()),
      )
    }
    schedule()
    const listener = native ? NativeApp.addListener('resume', resume) : undefined
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      void listener?.then((h) => h.remove())
    }
  }, [])
  function showSample() {
    const value = sampleLibrary()
    latest.current = value
    setLibrary(value)
    setSetup(false)
    setLink('')
    setError('')
    preference('disconnected', null)
  }
  async function disconnect(action: 'disconnect' | 'replace-sample' = 'disconnect') {
    if (!latest.current) return
    const id = latest.current.album.id
    try {
      for (const app of apps) await app.forgetLocal?.(id)
      forgetAppLayout(id)
      forgetSocial(id)
    } catch (error) {
      if (action !== 'replace-sample' || !webStorageBlocked(error)) throw error
      setStorageNotice(
        (prior) => prior || 'Browser storage is blocked. Some sample activity may remain.',
      )
    }
    if (!temporary.current) await forgetLibrary(id)
    setError('')
    if (native && !latest.current.sample) {
      await resetBinding(id).catch(() =>
        setError('Local data was cleared. Reopen Together before pairing again.'),
      )
    }
    preference('disconnected', '1')
    preference('order', null)
    preference('shuffle', null)
    latest.current = undefined
    setLink('')
    setChoice(undefined)
    setSetup(false)
    setLibrary(undefined)
  }
  async function choose(value: Library) {
    if (library?.sample) {
      try {
        await disconnect('replace-sample')
      } catch {
        setError('Couldn’t clear the sample. Please try again.')
        return
      }
    }
    setLink('')
    setChoice(undefined)
    update(value)
  }
  if (readFailure)
    return (
      <main className="welcome">
        <section>
          <Brand />
          <p role="alert">
            Couldn’t open the library on this device. Your saved data hasn’t been changed.
          </p>
          <button className="primary" onClick={() => window.location.reload()}>
            Retry
          </button>
        </section>
      </main>
    )
  if (practice)
    return (
      <App
        key={practice.album.id}
        library={practice}
        update={setPractice}
        togglePractice={togglePractice}
        now={now}
        refreshFeed={async () => practice.album}
        refresh={async () => {}}
        refreshing={false}
        connect={() => {}}
        addAlbum={async () => {}}
        removeAlbum={() => {}}
        disconnect={async () => {}}
        error=""
        dismiss={() => {}}
      />
    )
  if (library && !setup)
    return (
      <App
        key={library.album.id}
        togglePractice={togglePractice}
        connect={() => {
          window.scrollTo(0, 0)
          setSetup(true)
        }}
        library={library}
        update={update}
        now={now}
        refresh={async () => {
          await refresh(true)
        }}
        refreshFeed={() => refresh(false)}
        addAlbum={addAlbum}
        removeAlbum={removeAlbum}
        refreshing={!!pending}
        disconnect={disconnect}
        error={error}
        storageNotice={storageNotice}
        dismiss={() => setError('')}
      />
    )
  return (
    <main className="welcome">
      <section>
        <Brand />
        {!loaded ? (
          <LoaderCircle className="spinning" />
        ) : choice ? (
          <>
            <h1>Who’s here?</h1>
            <p>
              Choose a different profile on each phone. Keep both names in the same order when editing in
              Settings.
              {library?.sample &&
                ' Choosing a profile clears all sample activity, including photos, answers and workout logs.'}
            </p>
            {error && <p role="alert">{error}</p>}
            {choice.names.map((name, i) => (
              <button
                className="primary"
                key={i}
                onClick={() => void choose({ ...choice, viewer: i as 0 | 1 })}
              >
                {name}
              </button>
            ))}
            <button className="muted-button" onClick={() => setChoice(undefined)}>
              Back
            </button>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (link.trim()) void load(link.trim())
            }}
          >
            <h1>Your photos, just for two.</h1>
            <p>Connect a shared Google Photos album to see your photos as posts and daily stories.</p>
            <input
              type="url"
              autoComplete="off"
              readOnly={!!pending}
              autoCorrect="off"
              spellCheck={false}
              autoCapitalize="none"
              required
              aria-label="Google Photos album link"
              placeholder="Paste album link"
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                setError('')
              }}
            />
            <button className="primary" disabled={!link.trim() || !!pending}>
              {pending || 'Connect album'}
            </button>
            <label className="import-file">
              <FileUp size={17} />
              Import setup file
              <input
                type="file"
                accept=".txt,text/plain"
                aria-label="Import setup file"
                disabled={!!pending}
                onChange={async (e) => {
                  const file = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (!file) return
                  if (file.size > 65536)
                    return setError('Choose a small text file of shared album links.')
                  const contents = await file.text().catch(() => '')
                  if (!contents.trim()) return setError('This setup file is empty or unreadable.')
                  void load(contents.trim())
                }}
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button
              type="button"
              className="muted-button"
              disabled={!!pending}
              onClick={
                library?.sample
                  ? () => {
                      setSetup(false)
                      setError('')
                    }
                  : showSample
              }
            >
              {library?.sample ? 'Back to sample feed' : 'Try the sample feed'}
            </button>
            <small>
              <LockKeyhole size={14} />
              {native
                ? 'Your iPhone reads photos directly from Google.'
                : 'This preview server reads the album from Google.'}
            </small>
          </form>
        )}
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
