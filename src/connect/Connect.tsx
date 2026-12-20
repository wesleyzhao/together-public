import { useState } from 'react'
import { ChevronDown, Heart, Hourglass, Users } from 'lucide-react'
import { native } from '../library'
import { feedback } from '../feedback'
import type { SpaceProps } from '../spaces'
import { conversations, questionFor, type Pair, type Version, type Versions } from './conversations'
import { CardBrowser, FollowUp } from './CardBrowser'
import { Lake } from './Lake'
import './connect.css'

const todayLabel = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const pastLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

function Question({ day, version }: { day: string; version: Version }) {
  const { topic, prompt } = questionFor(day, version)
  return (
    <section className="connect-question">
      <div>
        <strong>{topic}</strong>
        <time dateTime={day}>{todayLabel.format(Date.parse(day))}</time>
      </div>
      <h2>{prompt}</h2>
      <Lake />
    </section>
  )
}

function Answers({
  names,
  pair,
  day,
  mixed,
}: {
  names: Pair
  pair: Pair
  day: string
  mixed?: Versions
}) {
  return (
    <div className="connect-answers">
      {pair.map((answer, i) => (
        <p key={i}>
          <strong>{names[i]}</strong>
          {mixed && <em>{questionFor(day, mixed[i]).prompt}</em>}
          {answer}
        </p>
      ))}
    </div>
  )
}

function Compose({
  library,
  social,
  day,
  ready,
  version,
}: SpaceProps & { ready: boolean; version: Version }) {
  const partner = library.names[library.viewer === 0 ? 1 : 0]
  // A partner using an older build can sync a different question while we type.
  const [draft, setDraft] = useState<{ text: string; version: Version }>()
  const text = draft?.text ?? ''
  const visibleVersion = draft?.version ?? version
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const answer = text.trim()
  const disclosure = library.practice
    ? 'Practice answers disappear when you leave practice.'
    : library.sample
      ? 'Sample answers stay here until you connect an album or reset the sample.'
      : native
        ? 'Your answer stays in shared history and syncs with your current or future iCloud partner.'
        : 'Answers stay in this browser.'
  async function share(panel: HTMLElement | null) {
    if (!answer || sending) return
    setSending(true)
    setError('')
    try {
      await social.publish(day, answer, visibleVersion === 2 ? 2 : undefined)
      if (panel?.isConnected) feedback('success')
    } catch {
      setError('Couldn’t save your answer. Please try again.')
      setSending(false)
      if (panel?.isConnected) feedback('error')
    }
  }
  return (
    <>
      <Question day={day} version={visibleVersion} />
      <form
        className="connect-compose"
        onSubmit={(event) => {
          event.preventDefault()
          // A successful save replaces the form, but keeps this profile’s panel.
          void share(event.currentTarget.parentElement)
        }}
      >
        <div className={'connect-hint' + (ready ? ' ready' : '')}>
          <Users size={15} aria-hidden="true" />
          <span>
            {ready
              ? 'Answer to reveal ' + partner + '’s reply'
              : 'See both answers once you’ve each replied.'}
          </span>
        </div>
        {version !== visibleVersion && (
          <small role="status">
            {partner} answered a different question. Your answer will stay with the question shown here.
          </small>
        )}
        <textarea
          aria-label="Your answer"
          placeholder="Your answer…"
          value={text}
          onChange={({ target }) =>
            setDraft(target.value ? { text: target.value, version: visibleVersion } : undefined)
          }
          maxLength={800}
          rows={3}
          readOnly={sending}
        />
        {text.length > 700 && <small>{800 - text.length} characters left</small>}
        {error && <p role="alert">{error}</p>}
        <button disabled={sending || !answer}>
          <Heart size={18} aria-hidden="true" />
          {sending ? 'Saving…' : 'Share answer'}
        </button>
        <small>{disclosure} Anyone on this device can switch profiles and read either answer.</small>
      </form>
    </>
  )
}

export default function Connect({ library, social, day }: SpaceProps) {
  const { viewer, names } = library
  const partner = names[viewer === 0 ? 1 : 0]
  const { own, partnerReady, together, history, version, mixed } = conversations(
    social.entries,
    day,
    viewer,
  )
  return (
    <div className="connect-space" key={[library.album.id, day, viewer].join(':')}>
      {own && <Question day={day} version={version} />}
      {together ? (
        <>
          <h2 className="connect-reveal" aria-live="polite">
            <Heart size={18} fill="currentColor" aria-hidden />
            Today’s answers
          </h2>
          {mixed && <p className="connect-hint">You answered different questions today.</p>}
          <Answers names={names} pair={together} day={day} mixed={mixed} />
          {!mixed && <FollowUp prompt={questionFor(day, version).followUp} />}
        </>
      ) : own ? (
        <>
          <div className="connect-hint ready" role="status">
            <Hourglass size={16} aria-hidden="true" />
            <span>Waiting for {partner}</span>
          </div>
          <div className="connect-answers">
            <p>
              <strong>Your answer</strong>
              {own}
            </p>
          </div>
        </>
      ) : (
        <Compose social={social} day={day} library={library} ready={partnerReady} version={version} />
      )}
      <CardBrowser />
      {history.length > 0 && (
        <section className="connect-history">
          <h2>Past conversations</h2>
          {history.map(([date, { answers, versions }]) => {
            const different = versions[0] !== versions[1]
            return (
              <details key={date}>
                <summary>
                  <span>
                    <time dateTime={date}>{pastLabel.format(Date.parse(date))}</time>
                    {different ? 'Two different questions' : questionFor(date, versions[0]).prompt}
                  </span>
                  <ChevronDown size={19} aria-hidden="true" />
                </summary>
                <Answers
                  names={names}
                  pair={answers}
                  day={date}
                  mixed={different ? versions : undefined}
                />
              </details>
            )
          })}
        </section>
      )}
    </div>
  )
}
