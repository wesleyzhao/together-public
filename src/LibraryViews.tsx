import { Bookmark, Heart, Images, Layers, MapPin, Play, Search, Settings, X } from 'lucide-react'
import { useEffect, useMemo, useState, useRef, type PointerEvent } from 'react'
import { feedback } from './feedback'
import type { Photo, Post } from './model'
import { Empty, photoDate, Picture, usePageSize, type Surface } from './ui'

export type Tab = 'Home' | 'Search' | 'Explore' | 'Activity' | 'Saved' | 'Profile'
type PickPost = (post: Post, index?: number) => void
export type Place = { name: string; shots: Photo[] }

function usePeek() {
  const [preview, setPreview] = useState<Photo>()
  const press = useRef<{ x: number; y: number; timer: number } | null>(null)
  const held = useRef(false)
  function clear() {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
    setPreview(undefined)
  }
  useEffect(() => {
    document.addEventListener('visibilitychange', clear)
    return () => {
      document.removeEventListener('visibilitychange', clear)
      if (press.current) window.clearTimeout(press.current.timer)
    }
  }, [])
  function controls(photo: Photo, open: () => void) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        clear()
        held.current = false
        if (e.pointerType === 'mouse' || !e.isPrimary) return
        const timer = window.setTimeout(() => {
          held.current = true
          setPreview(photo)
          feedback('tap')
        }, 350)
        press.current = { x: e.clientX, y: e.clientY, timer }
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const p = press.current
        if (p && !held.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) clear()
      },
      onPointerUp: clear,
      onPointerCancel: clear,
      onLostPointerCapture: clear,
      onClick(e: React.MouseEvent) {
        if (!held.current || e.detail === 0) open()
      },
    }
  }
  const peek = preview && (
    <div className="peek" aria-hidden="true">
      <div>
        <Picture photo={preview} size={540} priority />
        <span>{[preview.place, photoDate(preview)].filter(Boolean).join(' · ')}</span>
      </div>
    </div>
  )
  return { controls, peek }
}

function Grid({ posts, pick }: { posts: Post[]; pick: PickPost }) {
  const { controls, peek } = usePeek()
  const { limit, end } = usePageSize(posts.length, 24)
  return (
    <>
      <div className="gallery">
        {posts.slice(0, limit).map((post) => (
          <button {...controls(post.photos[0], () => pick(post))} key={post.id}>
            <Picture photo={post.photos[0]} size={540} />
            {post.photos.length > 1 ? (
              <Layers size={20} className="tile-icon" />
            ) : (
              post.photos[0].video && <Play className="tile-icon" size={19} fill="currentColor" />
            )}
          </button>
        ))}
      </div>
      {peek}
      <div ref={end} />
    </>
  )
}

function Matches({ query, posts, pick }: { query: string; posts: Post[]; pick: PickPost }) {
  const { controls, peek } = usePeek()
  const terms = query.toLocaleLowerCase().trim().split(/\s+/)
  const items = useMemo(
    () =>
      posts.flatMap((post) =>
        post.photos.map((photo, index) => ({
          photo,
          post,
          index,
          label: [photo.place, photoDate(photo, true), photo.caption].join(' ').toLocaleLowerCase(),
        })),
      ),
    [posts],
  )
  const results = items.filter(({ label }) => terms.every((t) => label.includes(t)))
  const { limit, end } = usePageSize(results.length, 24)
  if (!results.length)
    return (
      <Empty icon={<Search />} title="No results">
        Try a different place, month, or year.
      </Empty>
    )
  return (
    <>
      <p className="results-count">
        {results.length.toLocaleString()} {results.length === 1 ? 'photo' : 'photos'}
      </p>
      <div className="gallery">
        {results.slice(0, limit).map(({ photo, post, index }) => (
          <button key={photo.id} {...controls(photo, () => pick(post, index))}>
            <Picture photo={photo} size={540} />
          </button>
        ))}
      </div>
      {peek}
      <div ref={end} />
    </>
  )
}

type ViewProps = {
  tab: Tab
  ui: Surface
  posts: Post[]
  places: Place[]
  pick: PickPost
  settings: () => void
  query: string
  setQuery: (q: string) => void
}
export function LibraryViews({ tab, ui, posts, places, pick, settings, query, setQuery }: ViewProps) {
  const {
    social,
    library: { viewer, album, names },
  } = ui
  const [liked, setLiked] = useState(false)
  const saved = posts.filter((post) => social.saved(post.id))
  const activities = social.activity.flatMap((event) => {
    const post = posts.find((p) => p.id === event.postId)
    return post ? [{ ...event, post }] : []
  })
  const favorites = posts.filter((p) => social.likes(p.id).includes(viewer))
  return (
    <main className="library">
      <header className="view-heading">
        <h1>{tab === 'Profile' ? names.join(' & ') : tab}</h1>
        {tab === 'Profile' && (
          <button aria-label="Settings" onClick={settings}>
            <Settings />
          </button>
        )}
      </header>
      {tab === 'Profile' && (
        <>
          <div className="profile">
            <Picture photo={ui.portrait} size={360} className="avatar" />
            <div className="profile-copy">
              <div className="stats">
                {[
                  [posts.length, 'posts'],
                  [album.photos.length, 'photos'],
                  [places.length, 'places'],
                ].map(([num, label]) => (
                  <span key={label}>
                    <strong>{num.toLocaleString()}</strong>
                    {label}
                  </span>
                ))}
              </div>
              <button className="secondary" onClick={settings}>
                Edit profile
              </button>
            </div>
          </div>
          <div className="profile-tabs">
            <button className={!liked ? 'selected' : ''} onClick={() => setLiked(false)}>
              <Images size={18} />
              Posts
            </button>
            <button className={liked ? 'selected' : ''} onClick={() => setLiked(true)}>
              <Heart size={18} />
              Liked by {names[viewer]}
            </button>
          </div>
          {liked && !favorites.length ? (
            <Empty icon={<Heart />} title="No likes yet">
              Double-tap a photo to like it.
            </Empty>
          ) : (
            <Grid posts={liked ? favorites : posts} pick={pick} />
          )}
        </>
      )}
      {tab === 'Activity' &&
        (activities.length ? (
          <div className="activity">
            {activities.map((a, i) => (
              <button key={i} onClick={() => pick(a.post)}>
                <span className={'initial person' + a.author}>{names[a.author][0]}</span>
                <span>
                  <strong>{names[a.author]}</strong>{' '}
                  {a.text ? 'commented “' + a.text + '”' : 'liked a post'}{' '}
                  <small>{new Date(a.at).toLocaleDateString()}</small>
                </span>
                <Picture photo={a.post.photos[0]} />
              </button>
            ))}
          </div>
        ) : (
          <Empty icon={<Heart />} title="All quiet here">
            Your likes and comments will appear here.
          </Empty>
        ))}
      {tab === 'Saved' &&
        (saved.length ? (
          <Grid posts={saved} pick={pick} />
        ) : (
          <Empty icon={<Bookmark />} title="Save your favorites">
            Tap the bookmark on a post to come back to it here.
          </Empty>
        ))}
      {tab === 'Explore' &&
        (places.length ? (
          <div className="place-grid">
            {places.map(({ name, shots }) => (
              <button key={name} onClick={() => ui.onPlace(name)}>
                <Picture photo={shots[0]} size={600} />
                <div>
                  <strong>{name}</strong>
                  <small>
                    {shots.length} {shots.length === 1 ? 'photo' : 'photos'}
                  </small>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <Empty icon={<MapPin />} title="No shared places">
            Photos with location labels will appear here.
          </Empty>
        ))}
      {tab === 'Search' && (
        <>
          <div className="search">
            <Search size={19} />
            <input
              type="search"
              aria-label="Search photos"
              value={query}
              placeholder="Search by place, month, or year"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={19} />
              </button>
            )}
          </div>
          {query.trim() ? (
            <Matches query={query} posts={posts} pick={pick} />
          ) : (
            <Grid posts={posts} pick={pick} />
          )}
        </>
      )}
    </main>
  )
}
