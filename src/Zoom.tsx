import { useEffect, type RefObject } from 'react'
import './zoom.css'

function pinch([a, b]: TouchList) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  }
}

export function usePhotoZoom(rail: RefObject<HTMLDivElement | null>, photoId: string) {
  useEffect(() => {
    const slides = rail.current!
    let clear: (() => void) | undefined

    function start(event: TouchEvent) {
      if (event.touches.length !== 2 || !event.cancelable) return
      const button = slides.querySelector('.photo-tap[tabindex="0"]')
      const image = button?.querySelector('img')
      if (!image?.naturalWidth || !button) return
      if (!Array.from(event.touches).every((touch) => button.contains(touch.target as Node))) return
      const origin = pinch(event.touches)
      if (!origin.span) return
      clear?.()

      const photo = document.createElement('canvas')
      photo.width = image.naturalWidth
      photo.height = image.naturalHeight
      const context = photo.getContext('2d')
      if (!context) return
      context.drawImage(image, 0, 0)
      event.preventDefault()
      const rect = image.getBoundingClientRect()
      Object.assign(photo.style, {
        left: rect.left + 'px',
        top: rect.top + 'px',
        width: rect.width + 'px',
        height: rect.height + 'px',
        transformOrigin: `${origin.x - rect.left}px ${origin.y - rect.top}px`,
      })
      const layer = document.createElement('div')
      layer.className = 'photo-zoom'
      layer.setAttribute('aria-hidden', 'true')
      layer.append(photo)
      const host = slides.closest('dialog') ?? document.body
      host.append(layer)
      image.style.opacity = '0'

      const gesture = new AbortController()
      const { signal } = gesture
      const reset = () => {
        gesture.abort()
        layer.remove()
        photo.width = 0
        image.style.opacity = ''
        clear = undefined
      }
      clear = reset
      function move(e: TouchEvent) {
        if (e.touches.length !== 2) return
        e.preventDefault()
        const point = pinch(e.touches)
        const scale = Math.max(1, Math.min(4, point.span / origin.span))
        const dx = point.x - origin.x
        const dy = point.y - origin.y
        photo.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`
        layer.style.backgroundColor = `rgb(0 0 0 / ${Math.min(0.8, scale - 1)})`
      }
      function release() {
        gesture.abort()
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return reset()
        const timing = { duration: 220, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' } as const
        layer.animate({ backgroundColor: 'transparent' }, timing)
        photo.animate({ transform: 'none' }, timing).onfinish = () => {
          if (clear === reset) reset()
        }
      }
      document.addEventListener('touchmove', move, { passive: false, signal })
      document.addEventListener('touchend', release, { signal })
      document.addEventListener('touchcancel', reset, { signal })
      document.addEventListener('visibilitychange', reset, { signal })
      window.addEventListener('resize', reset, { signal })
    }

    slides.addEventListener('touchstart', start, { passive: false })
    return () => {
      slides.removeEventListener('touchstart', start)
      clear?.()
    }
  }, [rail, photoId])
}
