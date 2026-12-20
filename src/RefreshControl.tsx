import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'
import { feedback } from './feedback'
import './refresh.css'

const threshold = 94

type Props = {
  stream: RefObject<HTMLElement | null>
  enabled: boolean
  refreshing: boolean
  refresh: () => void
}

export function RefreshControl({ stream, enabled, refreshing, refresh }: Props) {
  const commitRefresh = useEffectEvent(refresh)
  const indicator = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const view = indicator.current!
    const offset = window.scrollY
    if (!refreshing && offset > 0 && view.offsetHeight) {
      const height = view.offsetHeight
      view.style.transition = 'none'
      view.removeAttribute('data-busy')
      window.scrollTo(0, Math.max(0, offset - height))
      view.style.removeProperty('transition')
    } else {
      view.toggleAttribute('data-busy', refreshing)
    }
  }, [refreshing])
  useEffect(() => {
    if (!enabled || refreshing) return
    const host = stream.current!
    const view = indicator.current!
    let start: { x: number; y: number; tracking: boolean; armed: boolean; signaled: boolean } | undefined

    function cancel() {
      start = undefined
      view.removeAttribute('data-drag')
      view.style.removeProperty('--pull')
      view.style.removeProperty('--progress')
    }

    function begin(e: TouchEvent) {
      cancel()
      if (
        e.touches.length !== 1 ||
        window.scrollY > 0 ||
        (window.visualViewport?.scale ?? 1) > 1 ||
        (e.target instanceof Element && e.target.closest('input, video, .live-clip, dialog'))
      )
        return
      const { clientX: x, clientY: y } = e.touches[0]
      start = { x, y, tracking: false, armed: false, signaled: false }
    }

    function move(e: TouchEvent) {
      if (!start) return
      if (e.touches.length !== 1 || !e.cancelable || window.scrollY > 0) return cancel()
      const dy = e.touches[0].clientY - start.y
      const dx = e.touches[0].clientX - start.x
      if (!start.tracking && Math.hypot(dx, dy) < 6) return
      if (!start.tracking && dy <= Math.abs(dx) * 1.18) return cancel()
      e.preventDefault()
      start.tracking = true
      const distance = Math.max(0, dy)
      const progress = Math.min(distance / threshold, 1)
      const height = 56 * progress + 36 * (1 - Math.exp(-Math.max(0, distance - threshold) / 150))
      view.setAttribute('data-drag', '')
      view.style.setProperty('--pull', height + 'px')
      view.style.setProperty('--progress', String(progress))
      start.armed = progress === 1
      if (start.armed && !start.signaled) {
        start.signaled = true
        feedback('tap')
      }
    }

    function end(e: TouchEvent) {
      const commit = start?.armed && !e.touches.length
      if (start?.tracking && e.cancelable) e.preventDefault()
      cancel()
      if (commit) commitRefresh()
    }

    host.addEventListener('touchstart', begin, { passive: true })
    host.addEventListener('touchmove', move, { passive: false })
    host.addEventListener('touchend', end, { passive: false })
    host.addEventListener('touchcancel', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      host.removeEventListener('touchstart', begin)
      host.removeEventListener('touchmove', move)
      host.removeEventListener('touchend', end)
      host.removeEventListener('touchcancel', cancel)
      document.removeEventListener('visibilitychange', cancel)
      cancel()
    }
  }, [stream, enabled, refreshing])

  return (
    <div className="refresh-control" ref={indicator} role="status">
      <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            stroke="currentColor"
            strokeLinecap="round"
            strokeWidth="3.5"
            d="M16 3.5v5.5"
            transform={`rotate(${i * 45} 16 16)`}
            opacity={0.18 + i * 0.117}
          />
        ))}
      </svg>
      {refreshing && <span>Refreshing feed…</span>}
    </div>
  )
}
