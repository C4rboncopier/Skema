/** The switch between light and dark: the new colours open like a circle from the button. */
export function startTheme(calm: () => boolean, changed: () => void) {
  const root = document.documentElement
  document.querySelector('.theme')!.addEventListener('click', (event) => {
    const change = () => {
      const dark = root.classList.toggle('dark')
      try {
        localStorage.setItem('skema-theme', dark ? 'dark' : 'light')
      } catch {
        // Storage is switched off: the choice lasts until the page is closed.
      }
      changed()
    }
    if (!document.startViewTransition || calm()) return change()
    const { left, top, width } = (event.currentTarget as Element).getBoundingClientRect()
    const [x, y] = [left + width / 2, top + width / 2]
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
    document.startViewTransition(change).ready.then(
      () =>
        root.animate(
          { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
          {
            duration: 700,
            easing: 'cubic-bezier(.16,1,.3,1)',
            pseudoElement: '::view-transition-new(root)',
          },
        ),
      // The browser skipped the movement (a hidden tab, say); the colours have changed all the same.
      () => {},
    )
  })
}
