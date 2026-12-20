import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { feedback } from './feedback'
import { practiceStorage } from './practice'
import { Share } from '@capacitor/share'
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Image,
  MapPin,
  Maximize,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shuffle,
  X,
} from 'lucide-react'
import { HeartIcon, HomeIcon, SaveIcon } from './PhotoIcons'
import { makePosts, makeStories, captureDate, timeSlot, openingPost } from './feed'
import { native, preference, type Library } from './library'
import { useSocial } from './social'
import { useImmersiveAppearance } from './theme'
import { RefreshControl } from './RefreshControl'
import type { Album, Order, Photo, Post, Story } from './model'
import { Arrow, Brand, imageUrl, Modal, Picture, usePageSize, type Surface } from './ui'
import { LibraryViews, type Place, type Tab } from './LibraryViews'
import { Comments, PostView } from './PostView'
import { StoryPlayer } from './StoryPlayer'
import { SettingsPanel } from './Settings'

import { ProfilePicker, SpacePage, SwitchButton, Switcher, type Space } from './AppSwitcher'
import { localDay } from './spaces'

type Overlay =
  | { kind: 'settings' | 'order' }
  | { kind: 'story'; index: number; reply?: Post }
  | { kind: 'post'; post: Post; index: number }
  | { kind: 'comments'; post: Post }
  | { kind: 'options'; post: Post; photo: Photo }
  | { kind: 'photo' | 'share'; photo: Photo }

const navigation = [
  ['Home', HomeIcon],
  ['Search', Search],
  ['Explore', MapPin],
  ['Activity', HeartIcon],
  ['Saved', SaveIcon],
] as const
const orders = { mix: 'For us', latest: 'Latest first', oldest: 'Oldest first' }
type Props = {
  togglePractice: () => void
  connect: () => void
  library: Library
  update: (lib: Library) => void
  now: number
  refresh: () => Promise<void>
  refreshFeed: () => Promise<Album | undefined>
  addAlbum: (link: string) => Promise<void>
  removeAlbum: (id: string) => void
  refreshing: boolean
  error: string
  storageNotice?: string
  dismiss: () => void
  disconnect: () => Promise<void>
}

function Stories({ stories, open, ui }: { stories: Story[]; open: (i: number) => void; ui: Surface }) {
  const rail = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)
  function check() {
    const el = rail.current!
    setLeft(el.scrollLeft > 5)
    setRight(el.scrollLeft + el.offsetWidth < el.scrollWidth - 5)
  }
  useEffect(() => {
    const observer = new ResizeObserver(check)
    observer.observe(rail.current!)
    return () => observer.disconnect()
  }, [stories])
  const scroll = (sign: number) =>
    rail.current!.scrollBy({ left: sign * rail.current!.offsetWidth * 0.78, behavior: 'smooth' })
  return (
    <section className="stories" aria-label="Stories">
      <div className="story-list" onScroll={check} ref={rail}>
        {stories.map((s, i) => (
          <button key={s.id} aria-label={'View story: ' + s.title} onClick={() => open(i)}>
            <span className={'ring' + (ui.social.seen(s.id) ? ' seen' : '')}>
              <Picture photo={s.photos[0]} priority={i < 6} />
            </span>
            <span>{s.title}</span>
          </button>
        ))}
      </div>
      {left && <Arrow click={() => scroll(-1)} label="Earlier stories" back />}
      {right && <Arrow click={() => scroll(1)} label="More stories" />}
    </section>
  )
}

function Feed({ posts, ui }: { posts: Post[]; ui: Surface }) {
  const { limit, end } = usePageSize(posts.length, 6)
  return (
    <div className="feed">
      {posts.slice(0, limit).map((post, i) => (
        <PostView post={post} key={post.id} ui={ui} priority={i === 0} />
      ))}
      <div ref={end} />
    </div>
  )
}

function SideAlbum({
  places,
  stories,
  ui,
  browse,
  open,
  settings,
}: {
  places: Place[]
  stories: Story[]
  ui: Surface
  browse: () => void
  open: (i: number) => void
  settings: () => void
}) {
  const {
    library: { album, names },
    portrait,
  } = ui
  const highlights = stories[0]
  const first = highlights.photos[0]
  const years = new Date().getFullYear() - captureDate(first).getUTCFullYear()
  const onDay = highlights.title === 'On this day'
  return (
    <aside className="discover">
      <div className="album-summary">
        <button onClick={ui.onProfile}>
          <Picture photo={portrait} className="avatar" />
          <span>
            <strong>{names.join(' & ')}</strong>
            <small>{album.photos.length.toLocaleString()} photos</small>
          </span>
        </button>
        <button aria-label="Album settings" onClick={settings}>
          <Settings size={20} />
        </button>
      </div>
      <h2>
        {onDay ? 'On this day' : 'In your stories'}
        <Clock3 size={18} />
      </h2>
      <button className="memory" onClick={() => open(0)}>
        <Picture photo={first} size={640} />
        <span>
          <strong>
            {onDay ? years + (years === 1 ? ' year ago' : ' years ago') : highlights.title}
          </strong>
          <small>
            {first.place ||
              captureDate(first).toLocaleDateString('en-US', {
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              })}
          </small>
        </span>
        <ChevronRight size={20} />
      </button>
      {!!places.length && (
        <>
          <h2>
            Your places<button onClick={browse}>See all</button>
          </h2>
          {places.slice(0, 4).map(({ name, shots }) => (
            <button className="place" key={name} onClick={() => ui.onPlace(name)}>
              <Picture photo={shots[Math.floor(shots.length / 2)]} />
              <span>
                <strong>{name}</strong>
                <small>
                  {shots.length} {shots.length === 1 ? 'photo' : 'photos'}
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </>
      )}
    </aside>
  )
}

export function App(props: Props) {
  const { library, now, update } = props
  const { album, viewer, avatar } = library
  const [practice] = useState(() => (library.practice ? practiceStorage() : undefined))
  const [profiles, setProfiles] = useState(false)
  const pref = practice?.preference ?? preference
  const [space, setSpace] = useState<Space>()
  const [unsavedEdits, setUnsavedEdits] = useState(false)
  const [leave, setLeave] = useState<() => void>()
  function protectEdits(proceed: () => void) {
    if (unsavedEdits) setLeave(() => proceed)
    else proceed()
  }
  const [switching, setSwitching] = useState(false)
  function switchApps() {
    feedback('tap')
    setSwitching(true)
  }
  function select(next?: Space) {
    setSwitching(false)
    if (space !== next)
      protectEdits(() => {
        feedback('selection')
        setSpace(next)
      })
  }
  const [tab, setTab] = useState<Tab>('Home')
  const [order, setOrder] = useState<Order>(() => {
    const recent = pref('order')
    return recent === 'latest' || recent === 'oldest' ? recent : 'mix'
  })
  const [shuffle, setShuffle] = useState(() => Number(pref('shuffle')) || 0)
  const [lead, setLead] = useState<{ id: string; slot: number }>()
  const [pulling, setPulling] = useState(false)
  const homePosition = useRef(0)
  const stream = useRef<HTMLElement>(null)
  const mast = useRef<HTMLElement>(null)
  const [overlay, setOverlay] = useState<Overlay>()
  useImmersiveAppearance(space === 'daily' || overlay?.kind === 'story' || overlay?.kind === 'photo')
  const [query, setQuery] = useState('')
  const [toast, setToast] = useState('')
  const [returnTo, setReturnTo] = useState<Extract<Overlay, { kind: 'post' }>>()
  const toastTimer = useRef<number>(0)
  useLayoutEffect(() => {
    setToast('')
    return () => window.clearTimeout(toastTimer.current)
  }, [viewer])
  const libraryPosts = useMemo(() => makePosts(album.photos, 'latest', now, 0), [album, now])
  const social = useSocial(album.id, viewer, libraryPosts, library.sample, practice?.activity)
  const posts = useMemo(() => {
    const list = makePosts(album.photos, order, now, shuffle)
    if (order !== 'mix') return list
    const firstVisit = !shuffle && timeSlot(new Date(now)) === timeSlot(new Date(library.opened))
    const promoted = lead?.slot === timeSlot(new Date(now)) ? lead.id : undefined
    if (promoted || firstVisit) {
      const index = promoted
        ? list.findIndex((post) => post.photos.some((p) => p.id === promoted))
        : library.sample
          ? list.findIndex((post) => post.id === album.photos[0].id)
          : list.indexOf(openingPost(list))
      if (index > 0) list.unshift(...list.splice(index, 1))
    }
    return list
  }, [album, order, now, shuffle, library.opened, library.sample, lead])
  const stories = useMemo(() => makeStories(album.photos, now), [album, now])
  const places = useMemo(() => {
    const items = new Map<string, Photo[]>()
    for (const photo of album.photos) {
      if (!photo.place) continue
      const shots = items.get(photo.place)
      if (shots) shots.push(photo)
      else items.set(photo.place, [photo])
    }
    return Array.from(items, ([name, shots]) => ({ name, shots })).sort(
      (a, b) => b.shots.length - a.shots.length,
    )
  }, [album])
  const portrait = useMemo(() => {
    const chosen =
      avatar && album.photos.find((p) => p.id === avatar || p.alternateIds?.includes(avatar))
    if (chosen) return chosen
    const series = openingPost(libraryPosts).photos
    return series[1] ?? series[0]
  }, [avatar, album, libraryPosts])
  const activeSlide = useRef(0)
  function open(next: Overlay) {
    if (next.kind === 'post') activeSlide.current = next.index
    if (overlay?.kind === 'post') setReturnTo({ ...overlay, index: activeSlide.current })
    setOverlay(next)
  }
  function close() {
    if (overlay?.kind === 'story' && overlay.reply) {
      setOverlay({ kind: 'story', index: overlay.index })
      return
    }
    setOverlay(returnTo)
    setReturnTo(undefined)
  }
  useLayoutEffect(() => {
    if (tab !== 'Home') {
      window.scrollTo(0, 0)
      return
    }
    window.scrollTo(0, homePosition.current)
    const header = mast.current!
    let last = window.scrollY
    function onScroll() {
      const y = Math.max(0, window.scrollY)
      if (y > 60 && Math.abs(y - last) < 6) return
      header.classList.toggle('retracted', y > 60 && y > last)
      header.classList.toggle('scrolled', y > 0)
      last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [tab])
  useEffect(() => {
    if (tab === 'Activity' && !space && !switching) social.markActivityRead()
  }, [tab, space, switching, social])

  function navigate(next: Tab, q = '') {
    if (tab !== next) feedback('selection')
    if (tab === 'Home' && next !== 'Home') homePosition.current = Math.max(0, window.scrollY)
    setQuery(q)
    setOverlay(undefined)
    setReturnTo(undefined)
    setTab(next)
    if (next === tab) window.scrollTo(0, 0)
  }
  function remix(nextAlbum: Album) {
    const known = new Set(album.photos.map((p) => p.id))
    const added = nextAlbum.photos
      .filter((p) => !known.has(p.id))
      .sort((a, b) => (b.addedAt ?? b.takenAt) - (a.addedAt ?? a.takenAt))
    let seed = shuffle + 1
    if (
      posts.length > 1 &&
      !added.length &&
      makePosts(nextAlbum.photos, 'mix', now, seed)[0].id === posts[0].id
    )
      seed++
    setLead(added.length ? { id: added[0].id, slot: timeSlot(new Date(now)) } : undefined)
    setShuffle(seed)
    pref('shuffle', String(seed))
  }
  async function pull(gesture = false) {
    if (pulling || props.refreshing) return
    if (!gesture) feedback('tap')
    if (overlay?.kind === 'order') close()
    window.scrollTo(0, 0)
    setPulling(true)
    void social.sync()
    try {
      const [fresh] = await Promise.all([
        props.refreshFeed(),
        new Promise((resolve) => setTimeout(resolve, 420)),
      ])
      if (fresh && order === 'mix' && window.scrollY <= 0 && stream.current?.offsetWidth) remix(fresh)
    } finally {
      setPulling(false)
    }
  }
  function home() {
    if (tab !== 'Home') return navigate('Home')
    if (window.scrollY <= 0) return void pull()
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  function changeOrder(next: Order, reshuffle = false) {
    if (order !== next || reshuffle) feedback('selection')
    setOrder(next)
    pref('order', next)
    if (reshuffle) remix(album)
    navigate('Home')
  }
  function notify(message: string) {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2200)
  }
  const settings = () => open({ kind: 'settings' })
  const story = (index: number) => open({ kind: 'story', index })
  async function share(photo: Photo) {
    if (overlay?.kind === 'options') close()
    if (library.practice) return notify('Photos stay in practice. Switch profiles to see activity.')
    if (library.sample) return notify('Connect an album to share your own photos.')
    const url = imageUrl(photo, 1800)
    try {
      if (native) await Share.share({ url })
      else if (navigator.share) await navigator.share({ url })
      else open({ kind: 'share', photo })
    } catch (e) {
      if (e instanceof Error && !/cancel|abort/i.test(e.name + e.message)) open({ kind: 'share', photo })
    }
  }
  const ui: Surface = {
    library,
    portrait,
    social,
    photosVisible: !space,
    notify,
    onProfile: () => navigate('Profile'),
    onComment: (post) => open({ kind: 'comments', post }),
    onPlace: (place) => navigate('Search', place),
    onOptions: (post, photo) => open({ kind: 'options', post, photo }),
    onShare: share,
    onExpand: (photo) => open({ kind: 'photo', photo }),
  }
  const active = tab === 'Home'
  const openOrder = () => open({ kind: 'order' })
  const banner =
    props.error || (album.total > album.photos.length ? 'Only part of the album loaded.' : '')
  return (
    <>
      <div inert={!!space} aria-hidden={space ? true : undefined}>
        <nav className="nav" aria-label="Navigation">
          <button className="wordmark" aria-label="Together" onClick={() => navigate('Home')}>
            <Brand />
          </button>
          {navigation.map(([title, Icon]) => (
            <button
              key={title}
              aria-label={title}
              aria-description={title === 'Activity' && social.unread ? 'New activity' : undefined}
              aria-current={tab === title ? 'page' : undefined}
              className={'nav-item nav-' + title}
              onClick={title === 'Home' ? home : () => navigate(title)}
            >
              <Icon
                className="nav-icon"
                strokeWidth={tab === title ? 2.3 : 1.9}
                fill={
                  tab === title && (title === 'Home' || title === 'Saved' || title === 'Activity')
                    ? 'currentColor'
                    : 'none'
                }
              />
              <span>{title}</span>
            </button>
          ))}
          <button
            className="nav-item"
            aria-label="Profile"
            aria-current={tab === 'Profile' ? 'page' : undefined}
            onClick={ui.onProfile}
          >
            <Picture photo={portrait} className="avatar" />
            <span>Profile</span>
          </button>
          <SwitchButton rail open={switchApps} />
          <button className="nav-item nav-settings" aria-label="Settings" onClick={settings}>
            <Settings strokeWidth={1.85} />
            <span>Settings</span>
          </button>
        </nav>
        <div className="shell">
          <main className="home" hidden={!active}>
            <section className="stream" ref={stream}>
              <header className="mast" ref={mast}>
                <button className="order" aria-label="Choose feed" onClick={openOrder}>
                  <Brand />
                  <strong>{orders[order]}</strong>
                  <ChevronDown size={17} />
                </button>
                <button
                  className="shuffle"
                  aria-label="Shuffle"
                  title="Shuffle memories"
                  onClick={() => changeOrder('mix', true)}
                >
                  <Shuffle size={22} />
                </button>
                <SwitchButton open={switchApps} />
                <button
                  className="heart-link"
                  aria-label="Activity"
                  aria-description={social.unread ? 'New activity' : undefined}
                  onClick={() => navigate('Activity')}
                >
                  <HeartIcon />
                </button>
              </header>
              {order !== 'mix' && (
                <button className="mobile-order" onClick={openOrder}>
                  {orders[order]}
                  <ChevronDown size={14} />
                </button>
              )}
              <RefreshControl
                stream={stream}
                enabled={active && !space && !switching && !overlay && !props.refreshing}
                refreshing={pulling}
                refresh={() => pull(true)}
              />
              <Stories stories={stories} ui={ui} open={story} />
              {library.practice ? (
                <div className="sample-bar practice-bar">
                  <strong>Practice</strong>
                  <button aria-label="Switch profile" onClick={() => setProfiles(true)}>
                    {library.names[viewer]} <ChevronDown size={16} />
                  </button>
                  <button onClick={props.togglePractice}>Exit practice</button>
                </div>
              ) : (
                library.sample && (
                  <div className="sample-bar">
                    <strong>Sample feed</strong>
                    <button onClick={props.connect}>
                      Connect album <ChevronRight aria-hidden size={16} />
                    </button>
                  </div>
                )
              )}
              {props.storageNotice && (
                <p className="banner" role="status">
                  {props.storageNotice}
                </p>
              )}
              {social.unsaved && (
                <div className="banner space-error" role="alert">
                  {social.error}
                  {social.retrySave && <button onClick={social.retrySave}>Retry save</button>}
                </div>
              )}
              {!!banner && (
                <div className="banner">
                  {banner}
                  <button onClick={props.refresh} disabled={props.refreshing}>
                    {props.refreshing ? 'Refreshing…' : 'Retry'}
                  </button>
                  {props.error && (
                    <button aria-label="Dismiss" onClick={props.dismiss}>
                      <X size={16} />
                    </button>
                  )}
                </div>
              )}
              <Feed key={order + shuffle} posts={posts} ui={ui} />
              <button className="again" onClick={() => changeOrder('mix', true)}>
                <Shuffle size={18} />
                Shuffle memories
              </button>
            </section>
            <SideAlbum
              places={places}
              stories={stories}
              ui={ui}
              browse={() => navigate('Explore')}
              open={story}
              settings={settings}
            />
          </main>
          {!active && (
            <LibraryViews
              {...{ tab, ui, posts: libraryPosts, places, query, setQuery, settings }}
              pick={(post, index = 0) => open({ kind: 'post', post, index })}
            />
          )}
        </div>
      </div>
      {space && (
        <SpacePage
          space={space}
          storage={practice?.forApp(space)}
          onUnsavedChange={setUnsavedEdits}
          select={select}
          open={switchApps}
          library={library}
          social={social}
          update={(value) => {
            if (value.viewer !== viewer) protectEdits(() => update(value))
          }}
          day={localDay(new Date(now))}
        />
      )}
      {profiles && <ProfilePicker library={library} update={update} close={() => setProfiles(false)} />}
      {leave && (
        <Modal title="Unsaved changes" close={() => setLeave(undefined)}>
          <div className="form-body">
            <p>
              Your latest edits couldn’t be saved. Stay to retry or export a workout backup before
              leaving.
            </p>
            <button className="primary" onClick={() => setLeave(undefined)}>
              Keep editing
            </button>
            <button
              className="muted-button danger"
              onClick={() => {
                setLeave(undefined)
                leave()
              }}
            >
              Discard unsaved edits
            </button>
          </div>
        </Modal>
      )}
      {switching && (
        <Switcher
          practice={practice}
          togglePractice={props.togglePractice}
          blocked={props.refreshing || social.unsaved || unsavedEdits}
          space={space}
          select={select}
          library={library}
          close={() => setSwitching(false)}
        />
      )}
      {overlay?.kind === 'order' && (
        <Modal title="Feed order" close={close}>
          <div className="menu">
            {(Object.keys(orders) as Order[]).map((key) => (
              <button key={key} onClick={() => changeOrder(key)}>
                <span>
                  {orders[key]}
                  {key === 'mix' && <small>New and past memories, mixed every four hours</small>}
                </span>
                {order === key && <Check size={20} />}
              </button>
            ))}
            <button onClick={() => pull()} disabled={pulling || props.refreshing}>
              <span>Refresh feed</span>
              <RefreshCw size={19} />
            </button>
          </div>
        </Modal>
      )}
      {overlay?.kind === 'settings' && (
        <Modal title="Settings" close={close}>
          <SettingsPanel {...props} social={social} close={close} />
        </Modal>
      )}
      {overlay?.kind === 'story' && (
        <Modal kind="story-modal" title="Stories" close={close}>
          <StoryPlayer
            stories={stories}
            start={overlay.index}
            viewer={viewer}
            posts={posts}
            social={social}
            close={close}
            replying={!!overlay.reply}
            comment={(reply) => setOverlay({ ...overlay, reply })}
          />
        </Modal>
      )}
      {overlay?.kind === 'post' && (
        <Modal kind="post-modal" title="Post" close={close}>
          <PostView
            post={overlay.post}
            ui={ui}
            initial={overlay.index}
            onSlide={(index) => {
              activeSlide.current = index
            }}
            priority
          />
        </Modal>
      )}
      {overlay?.kind === 'story' && overlay.reply && (
        <Modal title="Comments" kind="comments-modal" close={close}>
          <Comments ui={ui} post={overlay.reply} />
        </Modal>
      )}
      {overlay?.kind === 'comments' && (
        <Modal title="Comments" kind="comments-modal" close={close}>
          <Comments ui={ui} post={overlay.post} />
        </Modal>
      )}
      {overlay?.kind === 'options' && (
        <Modal title="Post options" close={close}>
          <div className="menu">
            <button onClick={() => ui.onExpand(overlay.photo)}>
              <Maximize size={19} />
              View full photo
            </button>
            <button
              onClick={() => {
                update({ ...library, avatar: overlay.photo.id })
                close()
                notify('Profile photo updated')
              }}
            >
              <Image size={19} />
              Use as profile photo
            </button>
            <button
              onClick={() => {
                const wasSaved = social.saved(overlay.post.id)
                const persisted = social.toggleSave(overlay.post.id)
                feedback(!persisted ? 'error' : wasSaved ? 'selection' : 'tap')
                close()
                if (!persisted) notify('Bookmark change is only in memory')
              }}
            >
              <Bookmark size={19} />
              {social.saved(overlay.post.id) ? 'Remove from saved' : 'Save post'}
            </button>
            <button onClick={() => share(overlay.photo)}>
              <Send size={19} />
              Share photo
            </button>
          </div>
        </Modal>
      )}
      {overlay?.kind === 'photo' && (
        <Modal title="Full photo" kind="lightbox" close={close}>
          <Picture photo={overlay.photo} size={2160} priority />
        </Modal>
      )}
      {overlay?.kind === 'share' && (
        <Modal title="Share photo" close={close}>
          <div className="form-body">
            <p>Anyone with this temporary link can view this photo.</p>
            <input
              aria-label="Photo link"
              readOnly
              value={imageUrl(overlay.photo, 1800)}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              className="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(imageUrl(overlay.photo, 1800))
                  close()
                  notify('Photo link copied')
                } catch {
                  document.querySelector<HTMLInputElement>('input[aria-label="Photo link"]')?.select()
                }
              }}
            >
              Copy link
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast}
        </div>
      )}
    </>
  )
}
