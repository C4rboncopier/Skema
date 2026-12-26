import type { RoomScene, TagName } from './roomScene'
import { RoomRule, type LampMode, type Room } from './roomRule'
import { stepTowards, wayTo, type Spot } from './walk'

const TAGS: readonly TagName[] = ['motion', 'light', 'board', 'lamp']
const OUTSIDE: Spot = { x: -3.05, z: 0.55 }
/** What the visitor does until somebody takes over: in, across the room, a rest, and out again. */
const ROUND: readonly (Spot & { rest: number })[] = [
  { x: -1.1, z: 0.9, rest: 0 },
  { x: 1.75, z: 0.85, rest: 6800 },
  { x: 1.2, z: 1.35, rest: 0 },
  { x: -0.9, z: -0.5, rest: 2600 },
  { ...OUTSIDE, rest: 6000 },
]

/** The room in 3D. It loads when it is near, and rests while it is out of view. */
export function startRoom(figure: HTMLElement, calm: () => boolean) {
  const $ = <T extends Element>(selector: string) => figure.querySelector<T>(selector)!
  const canvas = $<HTMLCanvasElement>('canvas')
  const daylight = $<HTMLInputElement>('.daylight')
  const modes = [...figure.querySelectorAll<HTMLInputElement>('[name="lamp"]')]
  const tags = TAGS.map((name) => $<HTMLElement>(`[data-say="${name}"]`))
  const rule = new RoomRule()
  const person = { ...OUTSIDE, face: Math.PI / 2, stride: 0, moving: 0 }

  let scene: RoomScene | null = null
  let room: Room | null = null
  let way: Spot[] = []
  let round = 0
  let restUntil = Infinity
  let ready = Infinity
  let taken = false
  let seen = false
  let frame = 0
  let before = 0
  let day = Number(daylight.value) / 100
  const yaw = { own: 0, pointer: 0, now: 0 }
  const tilt = { own: 0, pointer: 0, now: 0 }

  const mode = () => (modes.find((m) => m.checked)?.value ?? 'auto') as LampMode
  const say = (index: number, text: string, on: boolean) => {
    const tag = tags[index]!
    tag.classList.toggle('on', on)
    const value = tag.querySelector('dd')!
    if (value.textContent !== text) value.textContent = text
  }

  const step = (time: number) => {
    frame = 0
    if (!scene) return
    const dt = Math.min(0.05, (time - before) / 1000)
    before = time

    if (!taken && !calm() && way.length === 0 && time > restUntil) {
      const next = ROUND[round % ROUND.length]!
      way = wayTo(person, next)
      round += 1
      restUntil = Infinity
    }
    const goal = way.at(-1) ?? null
    const moved = stepTowards(person, way, dt)
    if (goal && way.length === 0 && !taken) {
      restUntil = time + ROUND[(round - 1) % ROUND.length]!.rest
    }
    person.moving += ((moved > 0 ? 1 : 0) - person.moving) * (1 - Math.exp(-dt * 12))
    person.stride += moved

    const inside = person.x > -2.5
    const next = rule.step(time, 1000 ** day, moved > 0 && inside, mode())
    // Nothing travels before the wires are in place.
    if (room && !calm() && time > ready) {
      if (next.motion !== room.motion) scene.pulse('motion', time, 800)
      if (next.dark !== room.dark) scene.pulse('light', time, 1100)
      if (next.lamp !== room.lamp) scene.pulse('lamp', time + (mode() === 'auto' ? 500 : 0), 1000)
    }
    say(0, next.motion ? 'Someone moves' : 'Nobody moves', next.motion)
    say(1, `${next.light}, ${next.dark ? 'dark' : 'bright'}`, next.dark)
    say(2, next.lamp ? 'lamp ON' : 'lamp OFF', next.lamp)
    say(3, next.lamp ? 'On' : 'Off', next.lamp)
    room = next

    const near = 1 - Math.exp(-dt * 5)
    yaw.now += (yaw.own + yaw.pointer - yaw.now) * near
    tilt.now += (tilt.own + tilt.pointer - tilt.now) * near
    scene.aim(yaw.now, tilt.now)
    scene.draw(time, dt, { ...next, day }, person, taken ? goal : null)
    tags.forEach((tag, i) => {
      const { x, y } = scene!.tag(TAGS[i]!)
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    })
    if (seen) wake()
  }
  /** The house rises once; then the visitor comes in. */
  const begin = () => {
    if (!scene?.begin(before)) return
    restUntil = before + 2100
    ready = before + 2800
  }
  const wake = () => (frame ||= requestAnimationFrame(step))

  const go = (to: Spot) => {
    taken = true
    way = wayTo(person, to)
    wake()
  }

  /* ---- Hands ---- */

  const place = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    return [
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    ] as const
  }
  let hold: {
    x: number
    y: number
    own: number
    up: number
    visitor: boolean
    far: boolean
  } | null = null
  canvas.addEventListener('pointerdown', (event) => {
    if (!scene || event.button !== 0) return
    const { visitor } = scene.pick(...place(event))
    hold = { x: event.clientX, y: event.clientY, own: yaw.own, up: tilt.own, visitor, far: false }
    canvas.setPointerCapture(event.pointerId)
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!scene) return
    const [x, y] = place(event)
    if (!hold) {
      if (event.pointerType !== 'touch' && !calm()) {
        yaw.pointer = x * 0.09
        tilt.pointer = y * 0.05
      }
      canvas.style.cursor = scene.pick(x, y).visitor ? 'grab' : ''
      return
    }
    const [dx, dy] = [event.clientX - hold.x, event.clientY - hold.y]
    hold.far ||= Math.hypot(dx, dy) > 6
    if (!hold.far) return
    canvas.style.cursor = 'grabbing'
    if (hold.visitor) {
      const { floor } = scene.pick(x, y)
      if (floor) go(floor)
    } else {
      yaw.own = Math.min(0.42, Math.max(-0.62, hold.own - dx * 0.0045))
      if (event.pointerType !== 'touch') {
        tilt.own = Math.min(0.42, Math.max(-0.2, hold.up + dy * 0.003))
      }
    }
  })
  const release = (event: PointerEvent) => {
    if (hold && !hold.far && event.type === 'pointerup' && scene) {
      const { floor } = scene.pick(...place(event))
      if (floor) go(floor)
    }
    hold = null
    canvas.style.cursor = ''
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('pointerleave', () => {
    yaw.pointer = 0
    tilt.pointer = 0
  })
  canvas.addEventListener('keydown', (event) => {
    const by = {
      ArrowLeft: [-0.5, 0],
      ArrowRight: [0.5, 0],
      ArrowUp: [0, -0.5],
      ArrowDown: [0, 0.5],
    }[event.key]
    if (!by) return
    event.preventDefault()
    const from = way.at(-1) ?? person
    go({ x: from.x + by[0]!, z: from.z + by[1]! })
  })
  daylight.addEventListener('input', () => {
    day = Number(daylight.value) / 100
    wake()
  })
  for (const m of modes) m.addEventListener('change', wake)

  /* ---- Loading ---- */

  const load = async () => {
    const { createRoom } = await import('./roomScene')
    scene = await createRoom(canvas)
    scene.colours()
    scene.resize()
    new ResizeObserver(() => {
      scene!.resize()
      wake()
    }).observe(canvas)
    figure.classList.add('ready')
    before = performance.now()
    if (calm()) {
      // One quiet picture: somebody just walked in and the lamp is on.
      scene.skipIntro()
      Object.assign(person, { x: 0.9, z: 1.05, face: 0.6 })
      rule.step(before, 1000 ** day, true, 'auto')
    } else if (seen) begin()
    wake()
  }
  const coming = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return
      coming.disconnect()
      load().catch(() => figure.classList.add('no-room'))
    },
    { rootMargin: '900px' },
  )
  coming.observe(canvas)
  new IntersectionObserver(
    ([entry]) => {
      seen = entry!.isIntersecting
      if (!seen) return
      before = performance.now()
      if (!calm() && entry!.intersectionRatio > 0.3) begin()
      wake()
    },
    { threshold: [0, 0.35] },
  ).observe(canvas)

  return {
    colours() {
      scene?.colours()
      wake()
    },
  }
}
