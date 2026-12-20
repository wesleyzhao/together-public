import { useEffect, useEffectEvent, useRef, useState, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Heart, LoaderCircle, Pause, Play, X } from 'lucide-react'
import { imageUrl, photoDate } from './ui'
import { feedback } from './feedback'
import type { Post, Story } from './model'
import type { Social } from './social'
import './story.css'

interface StoryPlayerProps {
  stories: Story[]
  start: number
  posts: Post[]
  social: Social
  viewer: 0 | 1
  close: () => void
  replying: boolean
  comment: (post: Post) => void
}

function Progress({ playing, advance }: { playing: boolean; advance: () => void }) {
  const bar = useRef<HTMLSpanElement>(null)
  const timer = useRef<Animation>(null)
  const next = useEffectEvent(advance)

  useEffect(() => {
    const animation = bar.current!.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: 6000,
      fill: 'both',
    })
    animation.pause()
    animation.onfinish = () => next()
    timer.current = animation
    return () => animation.cancel()
  }, [])

  useEffect(() => {
    if (playing) timer.current?.play()
    else timer.current?.pause()
  }, [playing])

  return <span ref={bar} />
}

export function StoryPlayer({
  stories,
  start,
  posts,
  social,
  viewer,
  close,
  comment,
  replying,
}: StoryPlayerProps) {
  const [deck] = useState(stories)
  const [{ group, slide }, setPosition] = useState({ group: start, slide: 0 })
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const [holding, setHolding] = useState(false)
  const press = useRef<{ id: number; x: number; y: number; time: number } | null>(null)
  const frameRef = useRef<HTMLElement>(null)
  const story = deck[group]
  const photo = story.photos[slide]
  const date = photoDate(photo)
  const post = posts.find((p) => p.photos.some((picture) => picture.id === photo.id))
  const liked = post && social.likes(post.id).includes(viewer)
  const playing = state === 'ready' && !paused && !hidden && !holding && !replying
  const src = imageUrl(photo, 1200, attempt ? 'retry' : undefined)
  const next = story.photos[slide + 1] ?? deck[group + 1]?.photos[0]

  function move(direction: -1 | 1, skipStory = false) {
    const target = slide + direction
    let index = group
    let frame = target
    if (skipStory || target < 0 || target >= story.photos.length) {
      index = Math.max(0, group + direction)
      if (index >= deck.length) return close()
      frame = !skipStory && index < group ? deck[index].photos.length - 1 : 0
    }
    if (group === index && frame === slide) return
    setPosition({ group: index, slide: frame })
    setState('loading')
    setAttempt(0)
  }

  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    if (replying || event.altKey || event.metaKey || event.ctrlKey) return
    if (event.key === 'ArrowRight') move(1)
    else if (event.key === 'ArrowLeft') move(-1)
    else if (event.key === ' ' && !(event.target instanceof HTMLButtonElement))
      setPaused((value) => !value)
    else return
    event.preventDefault()
  })

  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    const key = (event: KeyboardEvent) => handleKey(event)
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('keydown', key)
    }
  }, [])

  function begin(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    press.current = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp }
    setHolding(true)
  }

  function drag(event: PointerEvent<HTMLButtonElement>) {
    const start = press.current
    if (!start || start.id !== event.pointerId) return
    const dy = event.clientY - start.y
    const down = dy > Math.abs(event.clientX - start.x) ? dy : 0
    const frame = frameRef.current!
    frame.style.transition = 'none'
    frame.style.transform = `translateY(${down * 0.8}px) scale(${1 - Math.min(down / 1500, 0.16)})`
    frame.style.borderRadius = down ? '20px' : ''
  }

  function reset() {
    press.current = null
    setHolding(false)
    const frame = frameRef.current!
    frame.style.transition = ''
    frame.style.transform = ''
    frame.style.borderRadius = ''
  }

  function release(event: PointerEvent<HTMLButtonElement>, direction: -1 | 1) {
    const start = press.current
    if (!start || start.id !== event.pointerId) return
    reset()
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (dy > 70 && dy > Math.abs(dx)) close()
    else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1, true)
    else if (event.timeStamp - start.time < 260 && Math.hypot(dx, dy) < 20) move(direction)
  }

  function navigation(direction: -1 | 1) {
    return (
      <button
        className="story-step"
        aria-label={direction === -1 ? 'Previous photo' : 'Next photo'}
        onPointerDown={begin}
        onPointerMove={drag}
        onPointerUp={(e) => release(e, direction)}
        onLostPointerCapture={reset}
        onClick={(e) => {
          if (e.detail === 0) move(direction)
        }}
      >
        {direction === -1 ? <ChevronLeft /> : <ChevronRight />}
      </button>
    )
  }

  return (
    <div
      className="story-player"
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <section ref={frameRef} className="story-frame" aria-label="Story">
        {state === 'ready' && (
          <div className="story-background">
            <img alt="" src={src} />
          </div>
        )}
        <img
          className="story-picture"
          key={photo.id + ':' + attempt}
          src={src}
          alt={`${photo.place || story.title}, ${date}`}
          draggable={false}
          style={{ opacity: state === 'ready' ? 1 : 0 }}
          onLoad={() => {
            setState('ready')
            social.markSeen(story.id)
          }}
          onError={() => setState('error')}
        />
        {state === 'ready' && next && <img hidden alt="" src={imageUrl(next, 1200)} />}
        <div className="story-shade" />
        <div className="story-top">
          <div className="story-progress" aria-hidden="true">
            {story.photos.map((item, i) => (
              <div key={item.id}>
                {i < slide ? (
                  <span />
                ) : (
                  i === slide && <Progress playing={playing} advance={() => move(1)} />
                )}
              </div>
            ))}
          </div>
          <div className="story-heading">
            <img alt="" src={imageUrl(story.photos[0], 120, 'square')} />
            <div aria-live="polite">
              <strong>{story.title}</strong>
              <span>
                {date}{' '}
                <span className="story-index">
                  · {slide + 1} of {story.photos.length}
                </span>
              </span>
            </div>
            <button
              aria-label={paused ? 'Play story' : 'Pause story'}
              onClick={() => setPaused(!paused)}
            >
              {paused ? <Play size={18} fill="currentColor" /> : <Pause size={18} fill="currentColor" />}
            </button>
            <button aria-label="Close story" onClick={close}>
              <X size={28} />
            </button>
          </div>
        </div>
        <div className="story-navigation" onContextMenu={(event) => event.preventDefault()}>
          {navigation(-1)}
          {navigation(1)}
        </div>
        {state === 'loading' && <LoaderCircle className="story-spinner" aria-label="Loading photo" />}
        {state === 'error' && (
          <div className="story-error" role="alert">
            Couldn’t load this photo.
            <button
              aria-label="Retry photo"
              onClick={() => {
                setState('loading')
                setAttempt(attempt + 1)
              }}
            >
              Try again
            </button>
          </div>
        )}
        {post && (
          <div className="story-actions">
            <button aria-label="Comment on story" onClick={() => comment(post)}>
              Add a comment…
            </button>
            <button
              aria-label={liked ? 'Unlike story' : 'Like story'}
              aria-pressed={!!liked}
              onClick={() => {
                const persisted = social.toggleLike(post.id)
                feedback(!persisted ? 'error' : liked ? 'selection' : 'impact')
              }}
            >
              <Heart size={29} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
