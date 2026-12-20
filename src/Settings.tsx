import { useState } from 'react'
import {
  Check,
  CircleMinus,
  Cloud,
  Contrast,
  Images,
  LoaderCircle,
  Moon,
  Plus,
  RefreshCw,
  Sun,
} from 'lucide-react'
import { feedback, hasHaptics, hapticsEnabled, setHaptics } from './feedback'
import { isAlbumLink } from './google'
import { native, type Library } from './library'
import type { Album } from './model'
import type { Social } from './social'
import { Picture } from './ui'
import { SharingCheck } from './SharingCheck'
import { appearance, selectAppearance } from './theme'
import './albums.css'

type Props = {
  togglePractice: () => void
  connect: () => void
  library: Library
  update: (v: Library) => void
  refresh: () => Promise<void>
  refreshing: boolean
  addAlbum: (link: string) => Promise<void>
  removeAlbum: (id: string) => void
  disconnect: () => Promise<void>
  error: string
  social: Social
  close: () => void
}

function ConnectAlbum({ addAlbum, back }: Pick<Props, 'addAlbum'> & { back: () => void }) {
  const [link, setLink] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function connect() {
    if (pending) return
    if (!isAlbumLink(link.trim())) {
      setError('Paste a shared Google Photos album link.')
      return
    }
    setPending(true)
    setError('')
    try {
      await addAlbum(link.trim())
      back()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Couldn’t connect this album. Try again.')
      setPending(false)
    }
  }
  return (
    <form
      className="form-body album-connect"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void connect()
      }}
    >
      <h3>Add album</h3>
      <p>
        Paste a shared Google Photos link to include its photos in your feed and stories. Connect it on
        both phones.
      </p>
      <input
        aria-label="Additional album link"
        placeholder="Paste album link"
        type="url"
        autoFocus
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        readOnly={pending}
        value={link}
        onChange={(e) => {
          setLink(e.target.value)
          setError('')
        }}
      />
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="primary" disabled={pending || !link.trim()}>
        {pending ? (
          <>
            <LoaderCircle className="spinning" size={17} />
            Connecting…
          </>
        ) : (
          'Connect album'
        )}
      </button>
      <button type="button" className="muted-button" disabled={pending} onClick={back}>
        Cancel
      </button>
    </form>
  )
}

function AlbumRow({
  album,
  primary,
  refreshing,
  remove,
}: {
  album: Album
  primary: boolean
  refreshing: boolean
  remove: () => void
}) {
  const count = album.photos.length.toLocaleString()
  return (
    <div className="album-row">
      {album.photos.length ? (
        <Picture photo={album.photos[0]} className="album-thumb" size={120} />
      ) : (
        <Images size={42} />
      )}
      <div>
        <strong>{album.title}</strong>
        <small>
          {primary && 'Primary · '}
          {count}
          {album.total > album.photos.length && ' of ' + album.total.toLocaleString()}{' '}
          {album.total === 1 ? 'item' : 'items'}
        </small>
      </div>
      {!primary && (
        <button aria-label={'Remove ' + album.title} disabled={refreshing} onClick={remove}>
          <CircleMinus size={20} />
        </button>
      )}
    </div>
  )
}

const appearances = [
  ['dark', 'Dark', Moon],
  ['light', 'Light', Sun],
  ['system', 'System', Contrast],
] as const

function Appearance() {
  const [selected, setSelected] = useState(appearance)
  return (
    <fieldset className="appearance">
      <legend>Appearance</legend>
      <div>
        {appearances.map(([mode, title, Icon]) => (
          <label key={mode}>
            <input
              type="radio"
              name="appearance"
              value={mode}
              checked={selected === mode}
              onChange={() => {
                setSelected(mode)
                selectAppearance(mode)
              }}
            />
            <span>
              <Icon size={17} aria-hidden />
              {title}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type Panel = 'main' | 'add' | 'disconnect' | 'check' | { remove: Album }

export function SettingsPanel({
  togglePractice,
  connect,
  library,
  update,
  refresh,
  refreshing,
  addAlbum,
  removeAlbum,
  disconnect,
  error,
  social,
  close,
}: Props) {
  const [names, setNames] = useState(library.names)
  const [haptics, setFeedback] = useState(hapticsEnabled)
  const [person, setPerson] = useState(library.viewer)
  const [panel, setPanel] = useState<Panel>('main')
  const [warning, setWarning] = useState('')
  const back = () => setPanel('main')
  const multiple = library.sources.length > 1
  const sharing = native && !library.sample
  const disconnectLabel = library.sample
    ? 'Reset sample'
    : multiple
      ? 'Disconnect all albums'
      : 'Disconnect album'
  if (panel === 'check') return <SharingCheck back={back} />
  if (panel === 'add') return <ConnectAlbum addAlbum={addAlbum} back={back} />
  if (typeof panel === 'object') {
    const album = panel.remove
    return (
      <div className="form-body album-remove">
        <h3>Remove “{album.title}”?</h3>
        <p>
          Photos found only in this album will disappear from this device’s feed. The originals stay in
          Google Photos.
        </p>
        <button
          className="primary"
          disabled={refreshing}
          onClick={() => {
            removeAlbum(album.id)
            back()
          }}
        >
          Remove album
        </button>
        <button className="muted-button" onClick={back}>
          Cancel
        </button>
      </div>
    )
  }
  if (panel === 'disconnect')
    return (
      <div className="form-body">
        <h3>
          {library.sample
            ? 'Reset the sample?'
            : multiple
              ? 'Disconnect all albums?'
              : 'Disconnect this album?'}
        </h3>
        <p>
          This removes saved posts, Daily photos, Connect answers and workout logs for both profiles from
          this device.
          {!library.sample &&
            ' It also clears your album links and reactions. Google Photos and shared iCloud records stay intact.'}
        </p>
        {sharing && social.pending > 0 && (
          <p role="alert">
            This also deletes {social.pending} pending {social.pending === 1 ? 'change' : 'changes'} from
            this iPhone. Sync before disconnecting to keep them.
          </p>
        )}
        <button
          className="primary"
          disabled={refreshing}
          onClick={() =>
            social
              .disconnect(disconnect)
              .catch(() => setWarning('Couldn’t remove local data. Please try again.'))
          }
        >
          {disconnectLabel}
        </button>
        <button className="muted-button" onClick={back}>
          Cancel
        </button>
        {warning && <p role="alert">{warning}</p>}
      </div>
    )
  return (
    <div className="form-body album-settings">
      <h3>Who’s here?</h3>
      <p>
        {library.practice
          ? 'Choose either profile to see their side. Any name changes last only for this practice session.'
          : 'Use the same name order on both phones. Anyone using the app can switch profiles and see either person’s posts.'}
      </p>
      {names.map((name, i) => (
        <div className="name-row" key={i}>
          <button
            aria-pressed={person === i}
            aria-label={'Use profile ' + name}
            onClick={() => setPerson(i as 0 | 1)}
            className={person === i ? 'chosen' : ''}
          >
            {person === i && <Check size={16} />}
          </button>
          <input
            aria-label={'Name ' + (i + 1)}
            value={name}
            maxLength={32}
            onChange={(e) => setNames(i === 0 ? [e.target.value, names[1]] : [names[0], e.target.value])}
          />
        </div>
      ))}
      <button
        className="primary"
        disabled={names.some((n) => !n.trim()) || names[0].trim() === names[1].trim()}
        onClick={() => {
          if (person !== library.viewer) feedback('selection')
          update({ ...library, names: [names[0].trim(), names[1].trim()], viewer: person })
          close()
        }}
      >
        Save profile
      </button>
      <hr />
      {!library.practice && (
        <>
          <Appearance />
          {hasHaptics && (
            <button
              className="feedback-switch"
              role="switch"
              aria-label="Haptic feedback"
              aria-checked={haptics}
              onClick={() => {
                setHaptics(!haptics)
                setFeedback(!haptics)
              }}
            >
              Haptic feedback <i aria-hidden="true" />
            </button>
          )}
          <hr />
        </>
      )}
      {library.practice ? (
        <>
          <h3>Practice</h3>
          <p>
            Try both profiles here. Exiting or reloading discards all practice activity. Your regular
            feed stays separate.
          </p>
          <button className="setting-link" onClick={togglePractice}>
            Exit practice
          </button>
        </>
      ) : library.sample ? (
        <>
          <h3>Sample feed</h3>
          <p>
            Try both profiles on this device. Sample activity stays here until you reset it or connect
            your own Google Photos album.
          </p>
          <button className="setting-link" onClick={connect}>
            Connect album
          </button>
        </>
      ) : (
        <>
          <section aria-label="Shared albums">
            <div className="album-heading">
              <h3>Shared albums</h3>
              <button disabled={refreshing} onClick={() => setPanel('add')}>
                <Plus size={16} />
                Add album
              </button>
            </div>
            {library.sources.map(({ album }, index) => (
              <AlbumRow
                key={album.id}
                album={album}
                primary={index === 0}
                refreshing={refreshing}
                remove={() => setPanel({ remove: album })}
              />
            ))}
            <p>
              Use the same primary album on both phones for iCloud sharing. Connect each extra album on
              both phones, too.
            </p>
            <button
              className="setting-link"
              disabled={refreshing}
              onClick={() => {
                feedback('tap')
                void refresh()
              }}
            >
              <RefreshCw className={refreshing ? 'spinning' : ''} size={17} />
              {refreshing ? 'Refreshing…' : 'Refresh album'}
            </button>
            <small>Updated {new Date(library.updated).toLocaleString()}</small>
            {error && <p role="alert">{error}</p>}
          </section>
          <hr />
          <h3>Sharing with your partner</h3>
          {native ? (
            <>
              <p>
                {
                  {
                    connected: 'Connected to iCloud.',
                    waiting: 'Invitation pending. New activity stays here until your partner joins.',
                    offline: 'Waiting for iCloud.',
                    syncing: 'Checking iCloud…',
                    local: 'Saved on this device.',
                  }[social.status]
                }{' '}
                Only invite your partner. Past and future likes, comments, Daily photos, Connect answers
                and posted workout summaries are shared. Shared history can remain in iCloud, even after
                disconnecting.
              </p>
              <p role="status">
                {social.unsaved ? (
                  'Some activity is only in memory.'
                ) : social.pending ? (
                  <>
                    {social.pending} {social.pending === 1 ? 'change' : 'changes'} awaiting iCloud.{' '}
                    {social.pendingPosts} from shared apps.{' '}
                    {social.deferredPosts > 0 && 'Some need a compatible app version to sync. '}
                    {social.paused > 0 && 'Reconnect removed albums to resume paused activity.'}
                  </>
                ) : (
                  social.status === 'connected' && social.spacesReady && 'All changes synced.'
                )}
              </p>
              <button className="setting-link" onClick={social.invite}>
                <Cloud size={18} />
                {social.status === 'connected' || social.status === 'waiting'
                  ? 'Manage sharing'
                  : 'Invite via iCloud'}
              </button>
              <button
                className="setting-link"
                disabled={social.status === 'syncing'}
                onClick={() => {
                  feedback('tap')
                  void social.sync()
                }}
              >
                <RefreshCw size={17} />
                Sync now
              </button>
            </>
          ) : (
            <p>
              In this preview, both profiles share activity in this browser. You can sync between iPhones
              through a private iCloud invitation in the app.
            </p>
          )}
        </>
      )}
      {social.error && <p role="alert">{social.error}</p>}
      {native && !library.practice && (
        <>
          <hr />
          <button className="setting-link" onClick={() => setPanel('check')}>
            <Cloud size={18} /> Test iCloud sharing
          </button>
          <p>Check a private save or try two devices with sample posts.</p>
        </>
      )}
      {!library.practice && (
        <>
          <hr />
          <button className="danger" disabled={refreshing} onClick={() => setPanel('disconnect')}>
            {disconnectLabel}
          </button>
        </>
      )}
    </div>
  )
}
