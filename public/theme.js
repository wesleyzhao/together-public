// This small blocking script paints the saved scheme before React or the feed loads.
;(() => {
  const root = document.documentElement
  const chrome = document.querySelector('meta[name="theme-color"]')
  const system = window.matchMedia('(prefers-color-scheme: dark)')
  let mode = 'dark'
  let immersive = false
  try {
    const saved = localStorage.getItem('together.appearance')
    if (saved === 'light' || saved === 'system') mode = saved
  } catch {
    // Private browsing can disable storage. The in-memory choice still works.
  }

  function paint() {
    const dark = mode === 'dark' || (mode === 'system' && system.matches)
    const scheme = dark ? 'dark' : 'light'
    root.dataset.appearance = mode
    root.dataset.theme = scheme
    root.style.colorScheme = scheme
    root.style.backgroundColor = dark ? '#000000' : '#ffffff'
    chrome.content = dark || immersive ? '#000000' : '#ffffff'
  }

  paint()
  system.addEventListener('change', paint)
  window.addEventListener('together:appearance', ({ detail }) => {
    mode = detail.mode
    immersive = detail.immersive
    paint()
  })
})()
