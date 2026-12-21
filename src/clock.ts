// The feed rotates every four hours of local time. Recompute the next boundary
// on every foreground event, even if a timeout from the old time zone is pending.
export function startClock(update: (now: number) => void, hidden: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false

  function resume() {
    if (stopped) return
    clearTimeout(timer)
    timer = undefined
    if (hidden()) return
    const now = Date.now()
    const next = new Date(now)
    next.setHours(4 * (Math.floor(next.getHours() / 4) + 1), 0, 0, 0)
    timer = setTimeout(resume, Math.max(100, next.getTime() - now))
    update(now)
  }

  resume()
  return {
    resume,
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
