import { Capacitor, registerPlugin } from '@capacitor/core'
import { useLayoutEffect } from 'react'
import { preference } from './library'

type Appearance = 'dark' | 'light' | 'system'
type Options = { mode: Appearance; immersive: boolean }
const ios = registerPlugin<{ set(options: Options): Promise<void> }>('TogetherAppearance')

export function appearance(): Appearance {
  const saved = document.documentElement.dataset.appearance
  return saved === 'light' || saved === 'system' ? saved : 'dark'
}

function apply(mode: Appearance, immersive = false) {
  const detail = { mode, immersive }
  window.dispatchEvent(new CustomEvent('together:appearance', { detail }))
  if (Capacitor.isPluginAvailable('TogetherAppearance')) void ios.set(detail).catch(() => {})
}

// Match the native keyboard and status bar on the connection screen as well.
apply(appearance())

export function selectAppearance(mode: Appearance) {
  apply(mode)
  preference('appearance', mode)
}

export function useImmersiveAppearance(immersive: boolean) {
  useLayoutEffect(() => {
    if (!immersive) return
    apply(appearance(), true)
    return () => apply(appearance())
  }, [immersive])
}
