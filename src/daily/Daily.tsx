import { useRef, useState, type ChangeEvent } from 'react'
import { ArrowUp, Images, LockKeyhole, RotateCcw, SwitchCamera } from 'lucide-react'
import { native } from '../library'
import { feedback } from '../feedback'
import type { SpaceProps } from '../spaces'
import { dailyPairs, preparePhoto, type Pair } from './photos'
import './daily.css'

const todayDate = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const pastDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' })
const clock = new Intl.DateTimeFormat('en-US', { timeStyle: 'short' })

// Only render this view after both people have posted, or with just the viewer's own photo.
function Moment({
  pair,
  viewer,
  names,
  date,
}: {
  pair: Pair
  viewer: 0 | 1
  names: [string, string]
  date?: string
}) {
  const [swapped, setSwapped] = useState(false)
  const partner = viewer === 0 ? 1 : 0
  const owner = !pair[partner] || swapped ? viewer : partner
  const other = owner === 0 ? 1 : 0
  const photo = pair[owner]!
  const inset = pair[other]
  const suffix = date ? '’s photo on ' + date : '’s daily photo'
  return (
    <figure className="daily-frame daily-moment">
      <img alt={names[owner] + suffix} src={photo.text} loading={date ? 'lazy' : 'eager'} />
      {inset && (
        <button
          className="daily-inset"
          aria-label={'Show ' + names[other] + '’s photo larger' + (date ? ' on ' + date : '')}
          onClick={() => {
            feedback('selection')
            setSwapped(!swapped)
          }}
        >
          <img alt={names[other] + suffix} src={inset.text} loading={date ? 'lazy' : 'eager'} />
        </button>
      )}
      <figcaption aria-live={date ? 'off' : 'polite'}>
        <b>{names[owner]}</b>
        <time dateTime={new Date(photo.at).toISOString()}>{clock.format(photo.at)}</time>
      </figcaption>
    </figure>
  )
}

export default function Daily(props: SpaceProps) {
  const { library, day } = props
  // A pending shot belongs only to the profile, album and day that selected it.
  return <DailyView key={JSON.stringify([library.album.id, library.viewer, day])} {...props} />
}

function DailyView({ library, social, day }: SpaceProps) {
  const { viewer, names } = library
  const partner = viewer === 0 ? 1 : 0
  const { today, history } = dailyPairs(social.entries, day)
  const mine = today[viewer]
  const theirs = today[partner]
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [selfie, setSelfie] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const disclosure = library.practice
    ? 'Practice photos disappear when you leave practice.'
    : library.sample
      ? 'Sample posts stay on this device until you connect an album or reset the sample.'
      : native
        ? 'Posted photos stay in your shared history and sync with your current or future iCloud partner.'
        : 'Posted photos stay in this browser. Choose your partner’s profile to try both sides.'

  async function select(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file || busy) return
    setError('')
    setBusy('Preparing preview…')
    try {
      const preview = await preparePhoto(file)
      if (!input.isConnected) return
      setDraft(preview)
      feedback('tap')
    } catch (reason) {
      if (!input.isConnected) return
      setError(reason instanceof Error ? reason.message : 'Try another photo.')
      feedback('error')
    } finally {
      setBusy('')
    }
  }

  async function post() {
    if (!draft || mine || busy) return
    setError('')
    setBusy('Posting…')
    try {
      await social.publish(day, draft)
      setDraft('')
      if (panel.current) feedback('success')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Couldn’t save this photo. Try again.')
      if (panel.current) feedback('error')
    } finally {
      setBusy('')
    }
  }

  return (
    <section ref={panel} className="daily">
      <time className="daily-date" dateTime={day}>
        {todayDate.format(new Date(day + 'T12:00:00'))}
      </time>
      {mine ? (
        <>
          <Moment pair={today} viewer={viewer} names={names} />
          <h2 aria-live="polite">{theirs ? 'Today, together' : 'Waiting for ' + names[partner]}</h2>
          <p className="daily-tip">
            {theirs
              ? 'Tap the smaller photo to switch views.'
              : 'Your photos appear together once you’ve both posted.'}
          </p>
        </>
      ) : (
        <>
          {draft ? (
            <div className="daily-frame">
              <img alt="Your preview" src={draft} />
            </div>
          ) : (
            <div className="daily-frame daily-cover">
              {theirs && <LockKeyhole size={24} aria-hidden />}
              <h2>{theirs ? 'Post to reveal' : 'One day, two photos.'}</h2>
              <p>
                {theirs
                  ? names[partner] + ' shared a photo.'
                  : 'One from you. One from ' + names[partner] + '.'}
              </p>
              <span aria-live="polite">{selfie ? 'Front camera' : 'Rear camera'}</span>
            </div>
          )}
          <div className={'daily-actions' + (draft ? ' preview' : '')} aria-busy={!!busy}>
            {draft ? (
              <>
                <button
                  disabled={!!busy}
                  onClick={() => {
                    setDraft('')
                    setError('')
                  }}
                >
                  <RotateCcw size={17} />
                  Retake
                </button>
                <button className="daily-send" disabled={!!busy} onClick={post}>
                  Post photo
                  <ArrowUp size={21} strokeWidth={2.6} />
                </button>
              </>
            ) : (
              <>
                <label className="daily-tool">
                  <Images size={24} />
                  <input
                    aria-label="Choose from library"
                    type="file"
                    accept="image/*"
                    disabled={!!busy}
                    onChange={select}
                  />
                </label>
                <label className="daily-shutter">
                  <input
                    aria-label="Take a photo"
                    type="file"
                    accept="image/*"
                    capture={selfie ? 'user' : 'environment'}
                    disabled={!!busy}
                    onChange={select}
                  />
                </label>
                <button
                  className="daily-tool"
                  aria-label={selfie ? 'Use rear camera' : 'Use front camera'}
                  disabled={!!busy}
                  onClick={() => {
                    setSelfie(!selfie)
                    feedback('selection')
                  }}
                >
                  <SwitchCamera size={26} />
                </button>
              </>
            )}
          </div>
          {!!busy && <p role="status">{busy}</p>}
          {!!error && <p role="alert">{error}</p>}
          {draft && <p className="daily-tip">One photo a day. This is the final crop.</p>}
          <small>{disclosure}</small>
        </>
      )}
      {history.length > 0 && (
        <section className="daily-history">
          <h3>Past pairs</h3>
          {history.map(([date, pair]) => (
            <div key={date}>
              <time className="daily-date" dateTime={date}>
                {pastDate.format(new Date(date + 'T12:00:00'))}
              </time>
              <Moment date={date} pair={pair} viewer={viewer} names={names} />
            </div>
          ))}
        </section>
      )}
    </section>
  )
}
