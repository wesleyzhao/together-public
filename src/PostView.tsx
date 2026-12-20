import { useEffect, useRef, useState } from 'react'
import {
  Ellipsis,
  Heart,
  Maximize,
  MessageCircle,
  CircleDotDashed,
  Download,
  LoaderCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { HeartIcon, ReplyIcon, SaveIcon, ShareIcon } from './PhotoIcons'
import { feedback } from './feedback'
import { Capacitor } from '@capacitor/core'
import { bridge, native } from './library'
import type { Photo, Post } from './model'
import { Arrow, Empty, imageUrl, photoDate, Picture, type Surface } from './ui'
import { usePhotoZoom } from './Zoom'
import './live.css'

function Video({ photo }: { photo: Photo }) {
  const frame = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'error' | { src: string }>('idle')
  const active = state === 'loading' || typeof state === 'object'
  const remote = photo.url + '=dv'

  useEffect(() => {
    if (!active) return
    let closed = false
    let clipId: string | undefined
    function release(id: string) {
      void bridge.releaseClip({ id }).catch(() => {})
    }
    if (native) {
      bridge
        .prepareClip({ url: photo.url })
        .then(({ id, path }) => {
          if (closed) return release(id)
          clipId = id
          setState({ src: Capacitor.convertFileSrc(path) })
        })
        .catch(() => {
          if (!closed) setState('error')
        })
    }

    const visibility = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) setState('idle')
    })
    visibility.observe(frame.current!)
    return () => {
      closed = true
      visibility.disconnect()
      if (clipId) release(clipId)
    }
  }, [active, photo.url])

  return (
    <div ref={frame} className="live-clip">
      {typeof state === 'object' ? (
        <video
          controls
          playsInline
          autoPlay
          muted
          preload="metadata"
          poster={imageUrl(photo, 1000)}
          src={state.src}
          onError={() => setState('error')}
          onEnded={() => setState('idle')}
        />
      ) : state === 'error' && !native ? (
        <a className="live-badge" href={remote} target="_blank" rel="noreferrer" download>
          <Download size={15} /> Download clip
        </a>
      ) : (
        <button
          className="live-badge"
          aria-label={
            state === 'loading'
              ? 'Cancel playback'
              : state === 'error'
                ? 'Retry Live Photo'
                : 'Play Live Photo'
          }
          onClick={() => setState(state === 'loading' ? 'idle' : native ? 'loading' : { src: remote })}
        >
          {state === 'loading' ? (
            <>
              <LoaderCircle size={16} className="spinning" /> Loading
            </>
          ) : state === 'error' ? (
            <>
              <RotateCcw size={15} /> Retry
            </>
          ) : (
            <>
              <CircleDotDashed size={16} /> LIVE
            </>
          )}
        </button>
      )}
    </div>
  )
}

type Props = {
  post: Post
  ui: Surface
  priority?: boolean
  initial?: number
  onSlide?: (index: number) => void
}
export function PostView({ post, ui, priority, initial = 0, onSlide }: Props) {
  const {
    social,
    library: { viewer, names },
  } = ui
  const rail = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(initial)
  const [burst, setBurst] = useState(0)
  const lastTap = useRef(0)
  const { id, photos } = post
  const current = photos[index] ?? photos[0]
  usePhotoZoom(rail, current.id)
  const multi = photos.length > 1
  const likes = social.likes(id)
  const liked = likes.includes(viewer)
  const saved = social.saved(id)
  const comments = social.comments(id)
  const pair = names.join(' & ')
  const slide = (n: number) =>
    rail.current?.scrollTo({ left: n * rail.current.clientWidth, behavior: 'smooth' })
  useEffect(() => {
    const el = rail.current!
    if (initial) el.scrollLeft = el.clientWidth * initial
  }, [initial])

  useEffect(() => {
    // The first slide is already aligned. Reading or writing its position during
    // layout can force WebKit to render offscreen carousels as they scroll by.
    if (!index) return
    const el = rail.current!
    let width = el.clientWidth
    let frame: number
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width)
      if (!next || next === width) return
      width = next
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        el.scrollLeft = width * index
      })
    })
    observer.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [index])
  function like() {
    const persisted = social.toggleLike(id)
    feedback(!persisted ? 'error' : liked ? 'selection' : 'impact')
    if (!persisted) ui.notify('Reaction is only in memory')
  }
  function tap() {
    const now = Date.now()
    if (now - lastTap.current < 355) {
      setBurst(now)
      if (!liked) like()
      lastTap.current = 0
    } else lastTap.current = now
  }
  return (
    <article className="post" aria-label={pair + ' · ' + photoDate(current)}>
      <header className="byline">
        <button className="byline-user" onClick={ui.onProfile}>
          <Picture photo={ui.portrait} className="avatar" />
          <strong>{pair}</strong>
        </button>
        {current.place ? (
          <button className="subline" onClick={() => ui.onPlace(current.place!)}>
            {current.place}
          </button>
        ) : (
          <span className="subline">{photoDate(current, true)}</span>
        )}
        <button className="more" aria-label="Post options" onClick={() => ui.onOptions(post, current)}>
          <Ellipsis size={23} />
        </button>
      </header>
      <div
        className="frame"
        style={{ aspectRatio: Math.min(1.91, Math.max(0.8, photos[0].width / photos[0].height)) }}
      >
        <div
          className="slides"
          ref={rail}
          onScroll={(e) => {
            const el = e.currentTarget
            if (el.clientWidth) {
              const next = Math.max(
                0,
                Math.min(photos.length - 1, Math.round(el.scrollLeft / el.clientWidth)),
              )
              setIndex(next)
              onSlide?.(next)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault()
              slide(index + (e.key === 'ArrowRight' ? 1 : -1))
            }
          }}
        >
          {photos.map((p, i) => (
            <div key={p.id} className="slide">
              <button
                className="photo-tap"
                tabIndex={index === i ? 0 : -1}
                aria-label={'Photo ' + (i + 1) + ' of ' + photos.length}
                onClick={(e) => (e.detail === 0 ? ui.onExpand(p) : tap())}
              >
                {Math.abs(i - index) <= 1 && (
                  <Picture photo={p} size={1200} priority={priority && i === index} />
                )}
              </button>
              {ui.photosVisible && p.video && index === i && <Video photo={p} />}
            </div>
          ))}
        </div>
        {multi && (
          <span className="counter">
            {index + 1}/{photos.length}
          </span>
        )}
        {index > 0 && <Arrow label="Previous slide" back click={() => slide(index - 1)} />}
        {index < photos.length - 1 && <Arrow label="Next slide" click={() => slide(index + 1)} />}
        <button className="expand" aria-label="View full photo" onClick={() => ui.onExpand(current)}>
          <Maximize size={17} />
        </button>
        {!!burst && (
          <Heart
            key={burst}
            className="burst"
            fill="white"
            stroke="white"
            onAnimationEnd={() => setBurst(0)}
          />
        )}
      </div>
      <footer className="post-footer">
        {multi && (
          <div className="dots">
            {photos.map((p, i) => (
              <button
                aria-label={'Show slide ' + (i + 1)}
                key={p.id}
                className={i === index ? 'current' : ''}
                onClick={() => slide(i)}
              />
            ))}
          </div>
        )}
        <div className="actions">
          <button aria-label={liked ? 'Unlike' : 'Like'} onClick={like} className={liked ? 'liked' : ''}>
            <HeartIcon fill={liked ? 'currentColor' : 'none'} />
          </button>
          <button aria-label="Comment" onClick={() => ui.onComment(post)}>
            <ReplyIcon />
          </button>
          <button aria-label="Share photo" onClick={() => ui.onShare(current)}>
            <ShareIcon />
          </button>
          <button
            aria-label={saved ? 'Remove from saved' : 'Save'}
            onClick={() => {
              const persisted = social.toggleSave(id)
              feedback(!persisted ? 'error' : saved ? 'selection' : 'tap')
              ui.notify(
                !persisted
                  ? 'Bookmark change is only in memory'
                  : saved
                    ? 'Removed from saved'
                    : 'Saved',
              )
            }}
          >
            <SaveIcon fill={saved ? 'currentColor' : 'none'} />
          </button>
        </div>
        {!!likes.length && (
          <div className="likes">
            Liked by <strong>{likes.map((a) => (a === viewer ? 'you' : names[a])).join(' and ')}</strong>
          </div>
        )}
        {current.caption && (
          <div className="caption">
            <strong>{pair}</strong> {current.caption}
          </div>
        )}
        {!!comments.length && (
          <button className="comment-link" onClick={() => ui.onComment(post)}>
            {comments.length > 1 ? (
              'View all ' + comments.length + ' comments'
            ) : (
              <span>
                <strong>{names[comments[0].author]}</strong> {comments[0].text}
              </span>
            )}
          </button>
        )}
        {current.place && <div className="post-date">{photoDate(current, true)}</div>}
      </footer>
    </article>
  )
}

export function Comments({ post, ui }: { post: Post; ui: Surface }) {
  const {
    social,
    library: { names, viewer },
  } = ui
  const comments = social.comments(post.id)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  function insertEmoji(emoji: string) {
    const field = input.current!
    const start = field.selectionStart ?? field.value.length
    const end = field.selectionEnd ?? start
    if (field.value.length - (end - start) + emoji.length > field.maxLength) return
    field.focus({ preventScroll: true })
    field.setRangeText(emoji, start, end, 'end')
    setText(field.value)
  }
  useEffect(() => {
    const el = list.current!
    el.scrollTop = el.scrollHeight
  }, [comments.length])
  return (
    <>
      <div className="comment-list" ref={list}>
        {!comments.length && (
          <Empty icon={<MessageCircle />} title="No comments yet">
            Leave a note for {names[1 - viewer]}.
          </Empty>
        )}
        {comments.map((c) => (
          <div className="comment" key={c.id}>
            <span className={'initial person' + c.author}>{names[c.author][0]}</span>
            <div>
              <strong>{names[c.author]}</strong>{' '}
              <small>
                {new Date(c.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </small>
              <p>{c.text}</p>
            </div>
            {c.author === viewer && (
              <button aria-label="Delete comment" onClick={() => social.deleteComment(post.id, c.id)}>
                <Trash2 size={17} />
              </button>
            )}
          </div>
        ))}
      </div>
      {social.unsaved && (
        <p className="space-error" role="alert">
          {social.error}
        </p>
      )}
      <div role="group" aria-label="Quick emoji" className="quick-emoji">
        {['❤️', '😍', '😂', '🥹', '🔥', '👏', '😘'].map((emoji) => (
          <button
            key={emoji}
            aria-label={'Insert ' + emoji}
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => insertEmoji(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault()
          if (!text.trim()) return
          feedback(social.addComment(post.id, text) ? 'success' : 'error')
          setText('')
          input.current?.focus()
        }}
      >
        <span className={'initial person' + viewer}>{names[viewer][0]}</span>
        <label>
          <input
            ref={input}
            enterKeyHint="send"
            maxLength={2200}
            placeholder="Add a comment…"
            aria-label="Add a comment"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button disabled={!text.trim()}>Post</button>
        </label>
      </form>
    </>
  )
}
