// Before the first paint, so the page never flashes in the other colours.
;(() => {
  let chosen = null
  try {
    chosen = localStorage.getItem('skema-theme')
  } catch {
    // Storage is switched off: the system decides.
  }
  const dark = chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.add('js')
  document.documentElement.classList.toggle('dark', dark)
})()
