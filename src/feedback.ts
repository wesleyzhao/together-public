import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

export type Cue = 'selection' | 'tap' | 'impact' | 'success' | 'error'

const key = 'together.haptics'
export const hasHaptics = Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('Haptics')
let enabled = true
try {
  if (hasHaptics) enabled = localStorage.getItem(key) !== 'off'
} catch {
  // Feedback can still be turned off for this session without storage.
}
export function hapticsEnabled() {
  return enabled
}

export function setHaptics(value: boolean) {
  enabled = value
  try {
    localStorage.setItem(key, value ? 'on' : 'off')
  } catch {
    // Keep the in-memory choice.
  }
  if (value) feedback('tap')
}

// Native generators only. Never vibrate a browser, or block a user action on feedback.
export function feedback(cue: Cue) {
  if (!enabled || !hasHaptics || document.hidden) return
  void play(cue).catch(() => {})
}

async function play(cue: Cue) {
  if (cue === 'selection') {
    await Haptics.selectionStart()
    try {
      if (enabled && !document.hidden) await Haptics.selectionChanged()
    } finally {
      await Haptics.selectionEnd()
    }
  } else if (cue === 'success' || cue === 'error') {
    await Haptics.notification({
      type: cue === 'success' ? NotificationType.Success : NotificationType.Error,
    })
  } else {
    await Haptics.impact({ style: cue === 'impact' ? ImpactStyle.Medium : ImpactStyle.Light })
  }
}
