import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { CameraOff, ChevronLeft, ChevronRight, Heart, X } from 'lucide-react'
import { captureDate } from './feed'
import type { Photo, Post } from './model'
import type { Library } from './library'
import type { Social } from './social'
import './sheets.css'

export type Surface = {
  library: Library
  photosVisible: boolean
  portrait: Photo
  social: Social
  onComment: (post: Post) => void
  onProfile: () => void
  onOptions: (post: Post, photo: Photo) => void
  onShare: (photo: Photo) => void
  onExpand: (photo: Photo) => void
  onPlace: (place: string) => void
  notify: (message: string) => void
}

const shortDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const fullDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

export function photoDate(photo: Photo, long = false) {
  return (long ? fullDate : shortDate).format(captureDate(photo))
}

export function imageUrl(photo: Photo, size: number, mode?: 'square' | 'retry') {
  if (photo.url.startsWith('/sample/')) return photo.url
  const height = mode === 'square' ? size : Math.round(size * 1.5)
  const suffix = mode === 'square' ? '-c' : mode === 'retry' ? '-no' : ''
  return photo.url + '=w' + size + '-h' + height + suffix
}

export function Brand() {
  return (
    <span className="brand">
      Together
      <Heart aria-hidden fill="currentColor" strokeWidth={0} />
    </span>
  )
}

export function Picture({
  photo,
  size = 180,
  className = '',
  priority = false,
}: {
  photo: Photo
  size?: number
  className?: string
  priority?: boolean
}) {
  const [failedUrl, setFailed] = useState<string>()
  const [retry, setRetry] = useState(0)
  if (failedUrl === photo.url)
    return (
      <span
        className={'unavailable ' + className}
        onClick={(event) => {
          event.stopPropagation()
          setFailed(undefined)
          setRetry(retry + 1)
        }}
      >
        <CameraOff size={18} />
        {size >= 500 && <span>Tap to retry</span>}
      </span>
    )
  return (
    <img
      alt={[photo.place, photoDate(photo)].filter(Boolean).join(' · ')}
      className={className}
      src={imageUrl(photo, size, retry ? 'retry' : undefined)}
      draggable={false}
      fetchPriority={priority ? 'high' : 'auto'}
      loading={priority ? 'eager' : 'lazy'}
      onError={() => setFailed(photo.url)}
    />
  )
}

export function Arrow({
  back = false,
  click,
  label,
}: {
  back?: boolean
  click: () => void
  label: string
}) {
  const Icon = back ? ChevronLeft : ChevronRight
  return (
    <button aria-label={label} onClick={click} className={'arrow ' + (back ? 'prev' : 'next')}>
      <Icon size={17} strokeWidth={2.5} />
    </button>
  )
}

export function Modal({
  close,
  children,
  kind = '',
  title,
}: {
  close: () => void
  children: ReactNode
  kind?: string
  title: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ pointer: number; start: number } | null>(null)
  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !matchMedia('(max-width: 720px)').matches) return
    if ((event.target as Element).closest('button')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: event.pointerId, start: event.clientY }
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    ref.current!.style.translate = '0 ' + Math.max(0, event.clientY - drag.current.start) + 'px'
  }
  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    const dialog = ref.current!
    const distance = Math.max(0, event.clientY - drag.current.start)
    drag.current = null
    const dismiss = event.type === 'pointerup' && distance >= Math.min(105, dialog.offsetHeight * 0.3)
    const from = dialog.style.translate
    dialog.style.translate = ''
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (dismiss) close()
      return
    }
    const animation = dialog.animate(
      { translate: [from, dismiss ? '0 100%' : '0 0'] },
      {
        duration: dismiss ? 170 : 240,
        easing: dismiss ? 'ease-out' : 'cubic-bezier(.25,1.35,.4,1)',
        fill: dismiss ? 'forwards' : 'none',
      },
    )
    if (dismiss)
      animation.onfinish = () => {
        if (dialog.open) close()
      }
  }
  useEffect(() => {
    const dialog = ref.current!
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Announce the sheet itself before focusing any of its actions.
    dialog.autofocus = true
    dialog.showModal()
    return () => {
      dialog.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
      className={'modal ' + kind}
    >
      {kind === 'story-modal' ? (
        children
      ) : (
        <div className="modal-content">
          {kind === 'lightbox' || kind === 'post-modal' ? (
            <button aria-label="Close" className="overlay-close" onClick={close}>
              <X />
            </button>
          ) : (
            <div
              className="sheet-title"
              onPointerDown={beginDrag}
              onPointerMove={moveDrag}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
              onLostPointerCapture={finishDrag}
            >
              <span className="sheet-grabber" aria-hidden="true" />
              <strong>{title}</strong>
              <button aria-label="Close" onClick={close}>
                <X size={23} />
              </button>
            </div>
          )}
          {children}
        </div>
      )}
    </dialog>
  )
}

export function Empty({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <div className="empty">
      <div>{icon}</div>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export function usePageSize(length: number, step: number) {
  const [limit, setLimit] = useState(step)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (length <= limit || !end.current) return
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) setLimit((n) => n + step)
      },
      { rootMargin: '700px' },
    )
    io.observe(end.current)
    return () => io.disconnect()
  }, [length, limit, step])
  return { limit, end }
}
