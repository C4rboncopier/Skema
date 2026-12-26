/** Pictures of the app, flat, one at a time. The names above them choose which one. */
export function startViews(section: HTMLElement, calm: () => boolean) {
  const box = section.querySelector<HTMLElement>('.window')!
  const says = section.querySelector<HTMLElement>('.view-says')!
  const tabs = [...section.querySelectorAll<HTMLButtonElement>('[role="tab"]')]
  let chosen = tabs[0]!.dataset.view!
  let order = 0
  box.replaceChildren()

  const paint = async () => {
    const mine = ++order
    const image = new Image()
    image.alt = ''
    image.src = `/views/${chosen}-${document.documentElement.classList.contains('dark') ? 'dark' : 'light'}.webp`
    await image.decode().catch(() => undefined)
    if (mine !== order) return
    const old = [...box.children]
    box.append(image)
    if (old.length > 0 && !calm())
      await image.animate({ opacity: [0, 1] }, { duration: 200, easing: 'ease-out' }).finished
    for (const one of old) one.remove()
  }

  const choose = (tab: HTMLButtonElement) => {
    chosen = tab.dataset.view!
    for (const t of tabs) {
      t.setAttribute('aria-selected', String(t === tab))
      t.tabIndex = t === tab ? 0 : -1
    }
    says.textContent = tab.dataset.says!
    box.setAttribute('aria-label', `Skema: ${tab.textContent!.trim()}`)
    void paint()
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => choose(tab))
    tab.addEventListener('keydown', (event) => {
      const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
      if (!by) return
      event.preventDefault()
      const next = tabs[(i + by + tabs.length) % tabs.length]!
      next.focus()
      choose(next)
    })
  })
  // The first picture is asked for when it is near.
  const coming = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return
      coming.disconnect()
      void paint()
    },
    { rootMargin: '1000px' },
  )
  coming.observe(box)

  return {
    colours() {
      if (box.childElementCount > 0) void paint()
    },
  }
}
