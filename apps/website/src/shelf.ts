import type { ShelfScene } from './shelfScene'

const SPEED = 42

/** The parts travel by on their own, like on a belt. A hand on them stops the belt and moves it. */
export function startShelf(shelf: HTMLElement, calm: () => boolean) {
  const belt = shelf.querySelector('ul')!
  const own = [...belt.children] as HTMLElement[]
  const hold = shelf.parentElement!.querySelector<HTMLButtonElement>('.hold')!
  shelf.classList.add('belt')

  let wide = 1
  let at = 0
  let speed = 0
  let throwing = 0
  let stopped = false
  let over: number | null = null
  let grip: { x: number; at: number; far: boolean; last: number; time: number } | null = null
  let focused = false
  let seen = false
  let frame = 0
  let before = 0
  let scene: ShelfScene | null = null

  /** As many copies as the window needs, so the belt has no end. */
  const fit = () => {
    const item = own[0]!.offsetWidth
    wide = item * own.length
    const copies = Math.ceil(shelf.clientWidth / wide)
    while (belt.children.length < own.length * (1 + copies)) {
      for (const li of own) {
        const copy = li.cloneNode(true) as HTMLElement
        copy.setAttribute('aria-hidden', 'true')
        belt.append(copy)
      }
    }
    scene?.resize()
    wake()
  }

  const step = (time: number) => {
    frame = 0
    const dt = Math.min(0.05, (time - before) / 1000)
    before = time
    const runs = !stopped && !calm() && !grip && !focused && over === null
    speed += ((runs ? SPEED : 0) - speed) * (1 - Math.exp(-dt * 5))
    throwing *= Math.exp(-dt * 3.4)
    if (!grip) at += (speed + throwing) * dt
    const shift = ((at % wide) + wide) % wide
    belt.style.transform = `translate3d(${(-shift).toFixed(2)}px, 0, 0)`
    scene?.draw(dt, shift, over, calm())
    if (seen && !document.hidden) wake()
  }
  const wake = () => (frame ||= requestAnimationFrame(step))

  shelf.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    grip = { x: event.clientX, at, far: false, last: event.clientX, time: event.timeStamp }
    throwing = 0
    wake()
  })
  addEventListener('pointermove', (event) => {
    if (!grip) {
      const box = shelf.getBoundingClientRect()
      const inside =
        event.pointerType !== 'touch' &&
        event.target instanceof Node &&
        shelf.contains(event.target) &&
        event.clientX > box.left
      const item = wide / own.length
      over = inside
        ? Math.floor(((((event.clientX - box.left + at) % wide) + wide) % wide) / item)
        : null
      return
    }
    const by = event.clientX - grip.x
    if (!grip.far && Math.abs(by) > 5) {
      grip.far = true
      shelf.setPointerCapture(event.pointerId)
      shelf.classList.add('held')
    }
    at = grip.at - by
    const passed = Math.max(1, event.timeStamp - grip.time)
    throwing = throwing * 0.6 + ((grip.last - event.clientX) / passed) * 1000 * 0.4
    Object.assign(grip, { last: event.clientX, time: event.timeStamp })
  })
  const release = (event: PointerEvent) => {
    if (!grip) return
    if (calm() || event.timeStamp - grip.time > 90) throwing = 0
    grip = null
    over = null
    shelf.classList.remove('held')
  }
  addEventListener('pointerup', release)
  addEventListener('pointercancel', release)
  shelf.addEventListener('pointerleave', () => (over = null))
  shelf.addEventListener(
    'wheel',
    (event) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return
      event.preventDefault()
      at += event.deltaX
    },
    { passive: false },
  )
  shelf.addEventListener('keydown', (event) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    if (calm()) at += (by * wide) / own.length
    else throwing = by * 780
    wake()
  })
  shelf.addEventListener('focus', () => (focused = shelf.matches(':focus-visible')))
  shelf.addEventListener('blur', () => (focused = false))
  hold.addEventListener('click', () => {
    stopped = !stopped
    hold.setAttribute('aria-pressed', String(stopped))
    hold.setAttribute('aria-label', stopped ? 'Let the parts move' : 'Stop the parts')
  })

  new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting
    before = performance.now()
    if (seen) wake()
  }).observe(shelf)
  const coming = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return
      coming.disconnect()
      const connection = (navigator as { connection?: { saveData?: boolean } }).connection
      // Phones and slow connections keep the pictures.
      if (innerWidth <= 900 || connection?.saveData || matchMedia('(pointer: coarse)').matches)
        return
      void import('./shelfScene').then(({ createShelf }) => {
        scene = createShelf(shelf, own)
        scene?.resize()
        wake()
      })
    },
    { rootMargin: '700px' },
  )
  coming.observe(shelf)
  new ResizeObserver(fit).observe(shelf)
  fit()

  return { colours: () => scene?.colours() }
}
