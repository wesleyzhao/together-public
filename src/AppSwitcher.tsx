import {
  Component,
  Suspense,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { feedback } from './feedback'
import type { Practice, SessionStorage } from './practice'
import {
  Plus,
  Minus,
  ArrowUp,
  ArrowDown,
  Menu,
  Check,
  ChevronDown,
  ChevronLeft,
  UsersRound,
  LogOut,
  ChevronRight,
  LayoutGrid,
  Settings2,
} from 'lucide-react'
import { Empty, Modal } from './ui'
import { native, type Library } from './library'
import { spaceProps } from './spaces'
import type { Social } from './social'
import { apps, type Space } from './catalog'
import { readAppLayout, saveAppLayout, type AppLayout } from './appLayout'
import './spaces.css'

export type { Space } from './catalog'
type Navigation = { space?: Space; select: (id?: Space) => void }

export function SwitchButton({ open, rail = false }: { open: () => void; rail?: boolean }) {
  return (
    <button
      aria-label="Switch apps"
      title="Switch apps"
      onClick={open}
      className={rail ? 'nav-item nav-apps' : 'apps-button'}
    >
      <LayoutGrid size={23} />
      {rail && <span>Switch apps</span>}
    </button>
  )
}

export function Switcher({
  space,
  select,
  close,
  library,
  practice,
  togglePractice,
  blocked,
}: {
  close: () => void
  library: Library
  practice?: Practice
  togglePractice: () => void
  blocked: boolean
} & Navigation) {
  const [rows, setRows] = useState(() =>
    readAppLayout(library.album.id, library.viewer, practice?.preference),
  )
  const [editing, setEditing] = useState(false)
  const [failed, setFailed] = useState(false)
  const [drag, setDrag] = useState<{
    pointer: number
    index: number
    start: number
    height: number
    offset: number
    target: number
  }>()
  const [announcement, announce] = useState('')
  function save(next: AppLayout) {
    setRows(next)
    setFailed(!saveAppLayout(library.album.id, library.viewer, next, practice?.preference))
  }
  function move(index: number, delta: number) {
    if (!delta) return
    const next = [...rows]
    const target = index + delta
    if (!next[target]) return
    next.splice(target, 0, ...next.splice(index, 1))
    save(next)
    const title = apps.find((app) => app.id === next[target].id)!.title
    announce(`${title} moved to position ${target + 1} of ${rows.length}.`)
    feedback('tap')
  }
  function lift(event: PointerEvent, index: number) {
    if (drag || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const height = event.currentTarget.closest('.app-row')!.getBoundingClientRect().height
    feedback('impact')
    setDrag({ pointer: event.pointerId, index, start: event.clientY, height, offset: 0, target: index })
  }
  function reposition(event: PointerEvent) {
    if (!drag || drag.pointer !== event.pointerId) return
    const low = -drag.index * drag.height
    const high = (rows.length - 1 - drag.index) * drag.height
    const offset = Math.max(low, Math.min(high, event.clientY - drag.start))
    const target = drag.index + Math.round(offset / drag.height)
    if (target !== drag.target) feedback('selection')
    setDrag({ ...drag, target, offset })
  }
  function release(event: PointerEvent) {
    if (!drag || drag.pointer !== event.pointerId) return
    if (event.type === 'pointerup') move(drag.index, drag.target - drag.index)
    setDrag(undefined)
  }
  function offset(index: number) {
    if (!drag) return 0
    if (index === drag.index) return drag.offset
    if (index > drag.index && index <= drag.target) return -drag.height
    if (index < drag.index && index >= drag.target) return drag.height
    return 0
  }
  function toggle(id: Space) {
    feedback('selection')
    save(rows.map((row) => (row.id === id ? { ...row, enabled: !row.enabled } : row)))
  }
  return (
    <Modal title={editing ? 'Edit apps' : 'Your apps'} close={close}>
      <div className={editing ? 'app-list' : 'app-list launcher'}>
        <div className={editing ? 'edit-list' : 'launch-grid'}>
          {!editing && (
            <button
              aria-label="Photos"
              aria-current={!space ? 'page' : undefined}
              onClick={() => select()}
            >
              <img className="app-art" src="/apps/photos.svg" alt="" />
              <span>
                Photos<small>Feed, stories and memories</small>
              </span>
              {!space && <Check size={20} />}
            </button>
          )}
          {rows.map(({ id, enabled }, index) => {
            if (!editing && !enabled) return null
            const { title, description, art } = apps.find((app) => app.id === id)!
            return (
              <div
                key={id}
                className={editing ? 'app-row editing' : 'app-row'}
                data-lifted={drag?.index === index || undefined}
                style={drag && { transform: `translateY(${offset(index)}px)` }}
              >
                <button
                  aria-label={title}
                  aria-current={!editing && space === id ? 'page' : undefined}
                  aria-pressed={editing ? enabled : undefined}
                  onClick={() => (editing ? toggle(id) : select(id))}
                >
                  {editing && (
                    <i className={enabled ? 'app-toggle remove' : 'app-toggle add'}>
                      {enabled ? <Minus size={16} /> : <Plus size={16} />}
                    </i>
                  )}
                  <img className="app-art" src={art} alt="" />
                  <span>
                    {title}
                    <small>{editing ? (enabled ? 'Added' : 'Tap to add') : description}</small>
                  </span>
                  {!editing && space === id && <Check size={20} />}
                </button>
                {editing && (
                  <div className="app-order">
                    <button
                      disabled={!index}
                      aria-label={'Move ' + title + ' up'}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      disabled={index === rows.length - 1}
                      aria-label={'Move ' + title + ' down'}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={18} />
                    </button>
                    <i
                      className="move-handle"
                      aria-hidden="true"
                      onPointerDown={(event) => lift(event, index)}
                      onPointerMove={reposition}
                      onPointerUp={release}
                      onPointerCancel={release}
                      onLostPointerCapture={release}
                    >
                      <Menu size={21} />
                    </i>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="order-announcement" role="status">
          {announcement}
        </div>
        {failed && <p role="alert">Couldn’t save your changes on this device.</p>}
        {editing && (
          <p>
            Drag to reorder apps for {library.names[library.viewer]}. Photos always opens first. Removing
            an app keeps its data and sharing settings.
          </p>
        )}
        <div className="app-tools">
          {!editing && (
            <button
              className="practice-link"
              disabled={blocked && !practice}
              aria-label={practice ? 'Exit practice' : 'Try both profiles'}
              onClick={() => {
                feedback('tap')
                togglePractice()
              }}
            >
              {practice ? <LogOut size={21} /> : <UsersRound size={22} />}
              <span>
                {practice ? 'Exit practice' : 'Try both profiles'}
                <small>
                  {practice
                    ? 'Discard practice activity and return'
                    : blocked
                      ? 'Wait for refresh or save your activity first.'
                      : 'Practice with sample photos. Nothing is saved.'}
                </small>
              </span>
              <ChevronRight size={18} />
            </button>
          )}
          <button
            className="edit-apps"
            onClick={() => {
              feedback('selection')
              setEditing(!editing)
            }}
          >
            {!editing && <Settings2 size={20} />}
            {editing ? 'Done' : 'Edit apps'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

class ModuleBoundary extends Component<{ title: string; open: () => void; children: ReactNode }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    // React.lazy caches a rejected import for the lifetime of this page.
    return (
      <div role="alert">
        <Empty icon={<LayoutGrid aria-hidden />} title={`Couldn’t open ${this.props.title}`}>
          Reopen Together to try again.
          <button className="primary" onClick={this.props.open}>
            Choose another app
          </button>
        </Empty>
      </div>
    )
  }
}

export function SpacePage({
  space,
  select,
  open,
  update,
  ...props
}: Navigation & {
  library: Library
  social: Social
  storage?: SessionStorage
  onUnsavedChange: (unsaved: boolean) => void
  day: string
  space: Space
  open: () => void
  update: (library: Library) => void
}) {
  const { library, social } = props
  const { title, View, post } = apps.find((app) => app.id === space)!
  const [profiles, setProfiles] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    back.current?.focus({ preventScroll: true })
  }, [space])
  const local = library.sample || !native
  const status = library.practice
    ? 'Practice · Only on this device'
    : library.sample
      ? 'Sample · On this device'
      : local
        ? 'In this browser'
        : {
            connected: social.pending ? social.pending + ' pending' : 'iCloud shared',
            waiting: 'Invitation pending',
            offline: 'Sync paused',
            local: 'On this device',
            syncing: 'Syncing…',
          }[social.status]
  return (
    <div className="space-page" data-space={space}>
      <main key={space}>
        <header className="space-header">
          <button ref={back} aria-label="Back to Photos" onClick={() => select()}>
            <ChevronLeft size={27} />
          </button>
          <h1>{title}</h1>
          <button aria-label="Switch profile" className="space-person" onClick={() => setProfiles(true)}>
            <span>{library.names[library.viewer]}</span>
            <ChevronDown size={14} />
          </button>
          <SwitchButton open={open} />
        </header>
        <div className="space-status">
          {status}
          {!local && (
            <button
              onClick={() => {
                feedback('tap')
                void social.sync()
              }}
              disabled={social.status === 'syncing'}
            >
              Sync now
            </button>
          )}
        </div>
        {social.error && (
          <p className="space-error" role="alert">
            {social.error}
          </p>
        )}
        <ModuleBoundary
          key={JSON.stringify([space, library.album.id, library.viewer])}
          title={title}
          open={open}
        >
          <Suspense fallback={<p className="space-status">Opening {title}…</p>}>
            {(!post || social.spacesReady) && (
              <View
                storage={props.storage}
                onUnsavedChange={props.onUnsavedChange}
                {...spaceProps(space, library, social, props.day)}
              />
            )}
          </Suspense>
        </ModuleBoundary>
      </main>
      {profiles && <ProfilePicker library={library} update={update} close={() => setProfiles(false)} />}
    </div>
  )
}

export function ProfilePicker({
  library,
  update,
  close,
}: {
  library: Library
  update: (value: Library) => void
  close: () => void
}) {
  return (
    <Modal title="Switch profile" close={close}>
      <div className="menu profile-picker">
        <p>
          {library.practice
            ? 'Both profiles are for practice. Nothing is shared or saved when you exit.'
            : 'Anyone on this device can switch profiles and see either person’s posts.'}
        </p>
        {library.names.map((name, i) => (
          <button
            key={i}
            aria-pressed={library.viewer === i}
            onClick={() => {
              if (library.viewer !== i) feedback('selection')
              update({ ...library, viewer: i as 0 | 1 })
              close()
            }}
          >
            {name}
            {library.viewer === i && <Check size={19} />}
          </button>
        ))}
      </div>
    </Modal>
  )
}
