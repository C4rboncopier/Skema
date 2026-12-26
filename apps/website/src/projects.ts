/** The example projects as a row of pictures in depth: drag it, click one, or use the arrows. */
export function startProjects(section: HTMLElement, calm: () => boolean) {
  const deck = section.querySelector<HTMLElement>('.deck')!
  const cards = [...deck.querySelectorAll<HTMLElement>('li')]
  const count = cards.length
  deck.classList.add('deep')
  let goal = 0
  let now = calm() ? 0 : -1.4
  let grip: { x: number; at: number; far: boolean } | null = null
  let seen = false
  let frame = 0
  let before = 0
  let front = -1

  const around = (d: number) => ((((d + count / 2) % count) + count) % count) - count / 2
  const draw = (time: number) => {
    frame = 0
    const dt = Math.min(0.05, (time - before) / 1000)
    before = time
    now += (goal - now) * (calm() ? 1 : 1 - Math.exp(-dt * (grip ? 18 : 7)))
    const wide = cards[0]!.offsetWidth
    cards.forEach((card, i) => {
      const d = around(i - now)
      const far = Math.abs(d)
      const side = Math.sign(d) * Math.min(1, far)
      const x = (side * 0.62 + (d - side) * 0.3) * wide
      card.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${(-Math.min(far, 3.4) * 190).toFixed(1)}px) rotateY(${(-side * 38).toFixed(2)}deg)`
      card.style.zIndex = String(20 - Math.round(far * 4))
      card.style.setProperty('--far', Math.min(0.78, far * 0.42).toFixed(3))
      card.style.visibility = far > 3.4 ? 'hidden' : ''
    })
    const middle = ((Math.round(goal) % count) + count) % count
    if (middle !== front) {
      front = middle
      cards.forEach((card, i) => {
        card.classList.toggle('front', i === front)
        card.setAttribute('aria-hidden', String(i !== front))
      })
    }
    if (Math.abs(goal - now) > 0.0008 && seen) wake()
  }
  const wake = () => {
    if (!frame) before = Math.max(before, performance.now() - 16)
    frame ||= requestAnimationFrame(draw)
  }
  const go = (to: number) => {
    goal = to
    wake()
  }

  deck.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    grip = { x: event.clientX, at: goal, far: false }
  })
  addEventListener('pointermove', (event) => {
    if (!grip) return
    const by = event.clientX - grip.x
    if (!grip.far && Math.abs(by) > 6) {
      grip.far = true
      deck.setPointerCapture(event.pointerId)
      deck.classList.add('held')
    }
    if (grip.far) go(grip.at - by / (cards[0]!.offsetWidth * 0.62))
  })
  const release = (event: PointerEvent) => {
    if (!grip) return
    const { far, at, x } = grip
    grip = null
    deck.classList.remove('held')
    if (far) {
      // A short pull already goes to the next one.
      const by = goal - at
      return go(Math.abs(by) > 0.15 && Math.abs(by) < 0.5 ? at + Math.sign(by) : Math.round(goal))
    }
    if (event.type === 'pointercancel') return
    const box = deck.getBoundingClientRect()
    const side = (x - box.left - box.width / 2) / (cards[0]!.offsetWidth / 2)
    if (Math.abs(side) > 1) go(Math.round(goal) + Math.sign(side))
  }
  addEventListener('pointerup', release)
  addEventListener('pointercancel', release)
  deck.addEventListener('keydown', (event) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!by) return
    event.preventDefault()
    go(Math.round(goal) + by)
  })
  section.querySelectorAll<HTMLButtonElement>('[data-turn]').forEach((button) => {
    button.addEventListener('click', () => go(Math.round(goal) + Number(button.dataset.turn)))
  })
  new IntersectionObserver(
    ([entry]) => {
      seen = entry!.isIntersecting
      if (seen) wake()
    },
    { threshold: 0.15 },
  ).observe(deck)
  addEventListener('resize', wake)
  draw(performance.now())
}
