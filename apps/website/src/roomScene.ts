import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  Path,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  Scene,
  ShadowMaterial,
  Shape,
  SphereGeometry,
  SpotLight,
  CatmullRomCurve3,
  CurvePath,
  LineCurve3,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import esp from '../../../packages/parts/src/boards/esp32_devkit_v1/model.glb?url'
import ldr from '../../../packages/parts/src/sensors/ldr_module/model.glb?url'
import pir from '../../../packages/parts/src/sensors/pir_hcsr501/model.glb?url'
import relay from '../../../packages/parts/src/actuators/relay_1ch/model.glb?url'
import { centred, loadModel, surroundings } from './models'
import type { Room } from './roomRule'

/*
 * The Smart room project of the app as a room to look into. The visitor has the size of the person in Skema; the
 * sensors and the board are the real models, much larger than life so they can be seen.
 */

const HALF = { x: 2.5, z: 1.8 }
const HIGH = 2.5
const DOOR = { z: 0.55, wide: 1, high: 2.02 }
const WINDOW = { x: 1.2, y: 1.42, wide: 1.5, high: 1.05 }
const BACK = -HALF.z

export type TagName = 'motion' | 'light' | 'board' | 'lamp'
export interface RoomState extends Room {
  /** 0 = night, 1 = noon. */
  readonly day: number
}

const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Straight runs with the short 45° corners of the map. */
function wireOf(points: readonly Vector3[]) {
  const way = new CurvePath<Vector3>()
  for (let i = 1; i < points.length; i++) way.add(new LineCurve3(points[i - 1]!, points[i]!))
  return way
}

/** A leaf that grows from the middle and bends from one angle to another, folded a little along its middle. */
function leafShape(long: number, wide: number, from: number, to: number) {
  const shape = new PlaneGeometry(1, 1, 4, 14)
  const at = shape.getAttribute('position')
  for (let i = 0; i < at.count; i++) {
    const t = at.getY(i) + 0.5
    const across = at.getX(i) * (0.018 * (1 - t) + wide * Math.sin(Math.PI * t ** 1.25))
    const angle = from + (to - from) * t
    const bend = long / (to - from)
    const fold = Math.abs(across) * 0.45
    at.setXYZ(
      i,
      across,
      bend * (Math.sin(angle) - Math.sin(from)) + fold * Math.sin(angle),
      0.025 + bend * (Math.cos(from) - Math.cos(angle)) - fold * Math.cos(angle),
    )
  }
  shape.computeVertexNormals()
  return shape
}

export async function createRoom(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  scene.environment = surroundings(renderer)
  const camera = new PerspectiveCamera(27, 1, 0.5, 40)
  const world = new Group()
  scene.add(world)

  const paint = (color: number, roughness = 0.9) =>
    new MeshStandardMaterial({ color, roughness, metalness: 0 })
  const wallPaint = paint(0xffffff, 0.96)
  const floorPaint = paint(0xffffff, 0.82)
  const edgePaint = paint(0xffffff, 0.9)
  const softPaint = paint(0x5a78c8, 0.95)
  const woodPaint = paint(0xc99c6c, 0.75)
  const leafPaint = Object.assign(paint(0x3e8f63, 0.7), { side: DoubleSide })
  const soilPaint = paint(0x4a3a30, 1)
  const potPaint = paint(0xe8e9ee, 0.7)
  const rugPaint = paint(0xffffff, 1)
  const inkPaint = paint(0x20232e, 0.55)

  const add = (
    geometry: ConstructorParameters<typeof Mesh>[0],
    material: Material,
    [x, y, z]: readonly [number, number, number],
    parent: Group = world,
  ) => {
    const mesh = new Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  /* ---- The house ---- */

  const floor = new Group()
  world.add(floor)
  add(new BoxGeometry(HALF.x * 2 + 0.12, 0.14, HALF.z * 2 + 0.12), floorPaint, [0, -0.07, 0], floor)
  const step = add(
    new BoxGeometry(1.15, 0.14, 1.5),
    edgePaint,
    [-HALF.x - 0.63, -0.07, DOOR.z],
    floor,
  )
  step.castShadow = false

  const wall = (wide: number, hole: readonly [x: number, y: number, w: number, h: number]) => {
    const shape = new Shape()
    shape.moveTo(-wide / 2, 0)
    shape.lineTo(wide / 2, 0)
    shape.lineTo(wide / 2, HIGH)
    shape.lineTo(-wide / 2, HIGH)
    const [x, y, w, h] = hole
    const cut = new Path()
    cut.moveTo(x - w / 2, y)
    cut.lineTo(x - w / 2, y + h)
    cut.lineTo(x + w / 2, y + h)
    cut.lineTo(x + w / 2, y)
    shape.holes.push(cut)
    return new ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false })
  }
  const walls = new Group()
  world.add(walls)
  const { x: wx, y: wy, wide: ww, high: wh } = WINDOW
  add(wall(HALF.x * 2 + 0.2, [wx, wy - wh / 2, ww, wh]), wallPaint, [0, 0, BACK - 0.1], walls)
  const side = add(
    wall(HALF.z * 2, [-DOOR.z, 0.001, DOOR.wide, DOOR.high]),
    wallPaint,
    [-HALF.x - 0.1, 0, 0],
    walls,
  )
  side.rotation.y = Math.PI / 2

  // The frame of the window, and the sky behind it.
  const skyPaint = new MeshBasicMaterial()
  const sky = add(new PlaneGeometry(ww, wh), skyPaint, [wx, wy, BACK - 0.095], walls)
  sky.castShadow = false
  sky.receiveShadow = false
  const discPaint = new MeshBasicMaterial()
  const disc = add(new CircleGeometry(0.13, 40), discPaint, [wx, wy, BACK - 0.09], walls)
  disc.castShadow = false
  for (const [w, h, x, y] of [
    [ww + 0.1, 0.05, 0, wh / 2],
    [ww + 0.1, 0.05, 0, -wh / 2],
    [0.05, wh, -ww / 2, 0],
    [0.05, wh, ww / 2, 0],
    [0.035, wh, 0, 0],
    [ww, 0.035, 0, 0],
  ] as const) {
    add(new BoxGeometry(w, h, 0.06), potPaint, [wx + x, wy + y, BACK - 0.02], walls)
  }
  // The room has a ceiling for the light, but not for the reader.
  const ceiling = add(
    new BoxGeometry(HALF.x * 2 + 0.3, 0.05, HALF.z * 2 + 0.3),
    new MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
    [0, HIGH + 0.03, 0],
  )
  ceiling.receiveShadow = false

  /* ---- What stands in it ---- */

  const things: Group[] = []
  const thing = (x: number, z: number) => {
    const group = new Group()
    group.position.set(x, 0, z)
    world.add(group)
    things.push(group)
    return group
  }
  const rug = thing(0.4, 0.35)
  add(new CylinderGeometry(1.08, 1.08, 0.014, 64), rugPaint, [0, 0.008, 0], rug)
  const sofa = thing(1.35, -1.22)
  add(new RoundedBoxGeometry(1.75, 0.3, 0.78, 4, 0.08), softPaint, [0, 0.27, 0.02], sofa)
  add(new RoundedBoxGeometry(1.75, 0.62, 0.22, 4, 0.09), softPaint, [0, 0.46, -0.31], sofa)
  for (const s of [-1, 1]) {
    add(new RoundedBoxGeometry(0.2, 0.46, 0.8, 4, 0.08), softPaint, [s * 0.86, 0.34, 0.02], sofa)
    add(new RoundedBoxGeometry(0.76, 0.13, 0.62, 4, 0.06), softPaint, [s * 0.38, 0.47, 0.06], sofa)
    for (const z of [-0.3, 0.32]) {
      add(new CylinderGeometry(0.022, 0.018, 0.13, 12), woodPaint, [s * 0.78, 0.065, z], sofa)
    }
  }
  const table = thing(0.4, 0.35)
  add(new CylinderGeometry(0.36, 0.36, 0.035, 48), woodPaint, [0, 0.36, 0], table)
  for (const a of [0, 1, 2]) {
    const leg = add(
      new CylinderGeometry(0.018, 0.014, 0.36, 12),
      inkPaint,
      [0.23 * Math.cos((a * Math.PI * 2) / 3), 0.18, 0.23 * Math.sin((a * Math.PI * 2) / 3)],
      table,
    )
    leg.castShadow = true
  }
  const plant = thing(-2.05, -1.32)
  add(new CylinderGeometry(0.17, 0.12, 0.28, 40), potPaint, [0, 0.14, 0], plant)
  add(new CylinderGeometry(0.185, 0.18, 0.055, 40, 1, true), potPaint, [0, 0.275, 0], plant)
  add(new CylinderGeometry(0.17, 0.17, 0.01, 40), soilPaint, [0, 0.283, 0], plant)
  // Rings of leaves around one middle: upright inside, bending over outside.
  for (const { count, long, wide, from, to, turn } of [
    { count: 3, long: 0.5, wide: 0.12, from: 0.04, to: 0.4, turn: 0.4 },
    { count: 5, long: 0.48, wide: 0.13, from: 0.2, to: 1.05, turn: 0 },
    { count: 7, long: 0.4, wide: 0.12, from: 0.5, to: 1.75, turn: 0.25 },
  ]) {
    const blade = leafShape(long, wide, from, to)
    for (let i = 0; i < count; i++) {
      const leaf = add(blade, leafPaint, [0, 0.28, 0], plant)
      leaf.rotation.y = turn + (i / count) * Math.PI * 2
    }
  }

  /* ---- The lamp ---- */

  const lampAt = new Vector3(0.4, 1.72, 0.35)
  const lamp = new Group()
  lamp.position.copy(lampAt)
  world.add(lamp)
  add(
    new CylinderGeometry(0.008, 0.008, HIGH - lampAt.y, 8),
    inkPaint,
    [0, (HIGH - lampAt.y) / 2, 0],
    lamp,
  )
  const shade = add(
    new CylinderGeometry(0.07, 0.3, 0.2, 48, 1, true),
    inkPaint,
    [0, -0.04, 0],
    lamp,
  )
  shade.material = Object.assign(inkPaint.clone(), { side: DoubleSide })
  const bulbPaint = new MeshStandardMaterial({
    color: 0xfff0d0,
    roughness: 0.4,
    emissive: 0xffc66b,
  })
  const bulb = add(new SphereGeometry(0.075, 24, 16), bulbPaint, [0, -0.1, 0], lamp)
  bulb.castShadow = false
  const beam = new SpotLight(0xffd49a, 0, 7, 1.12, 0.45, 1.4)
  beam.position.copy(lampAt).y -= 0.12
  beam.target.position.set(lampAt.x, 0, lampAt.z)
  beam.castShadow = true
  beam.shadow.mapSize.set(1024, 1024)
  beam.shadow.bias = -0.0004
  beam.shadow.normalBias = 0.02
  world.add(beam, beam.target)

  /* ---- The parts of the project ---- */

  const PARTS = [
    { url: pir, size: 0.42, at: [-1.95, 1.98], turn: 0 },
    { url: ldr, size: 0.44, at: [2.18, 2.12], turn: Math.PI / 2 },
    { url: esp, size: 0.74, at: [-1.05, 1.3], turn: Math.PI / 2 },
    { url: relay, size: 0.46, at: [-0.35, 1.95], turn: Math.PI / 2 },
  ] as const
  const parts = await Promise.all(
    PARTS.map(async ({ url, size, at, turn }) => {
      const { group, size: real } = centred(await loadModel(url))
      const scale = size / Math.max(real.x, real.z)
      group.scale.setScalar(scale)
      group.rotation.y = turn
      const mount = new Group()
      // Lying on a table, they look up. On the wall they look into the room.
      mount.rotation.x = Math.PI / 2
      mount.position.set(at[0], at[1], BACK + (real.y * scale) / 2 + 0.005)
      mount.add(group)
      world.add(mount)
      return mount
    }),
  )

  const z = BACK + 0.03
  const at = (x: number, y: number, depth = z) => new Vector3(x, y, depth)
  const WIRES = {
    motion: {
      color: 0x22c7bd,
      way: wireOf([at(-1.95, 1.8), at(-1.95, 1.36), at(-1.85, 1.26), at(-1.23, 1.26)]),
    },
    light: {
      color: 0x22c7bd,
      way: wireOf([
        at(2.18, 1.9),
        at(2.18, 0.86),
        at(2.08, 0.76),
        at(-0.95, 0.76),
        at(-1.05, 0.86),
        at(-1.05, 0.96),
      ]),
    },
    lamp: {
      color: 0xffb02e,
      way: wireOf([
        at(-0.87, 1.38),
        at(-0.45, 1.38),
        at(-0.35, 1.48),
        at(-0.35, HIGH - 0.13),
        at(-0.25, HIGH - 0.03),
        at(lampAt.x, HIGH - 0.03),
        new Vector3(lampAt.x, HIGH - 0.03, lampAt.z),
        new Vector3(lampAt.x, lampAt.y + 0.05, lampAt.z),
      ]),
    },
  } as const
  type WireName = keyof typeof WIRES
  const wires = Object.values(WIRES).map(({ color, way }) => {
    const points = way.getPoints(1)
    // A tube with hard corners: many short steps on a curve without slack.
    const curve = new CatmullRomCurve3(points, false, 'catmullrom', 0)
    const geometry = new TubeGeometry(curve, 160, 0.017, 10)
    const mesh = add(geometry, new MeshStandardMaterial({ color, roughness: 0.5 }), [0, 0, 0])
    return { mesh, count: geometry.index!.count }
  })
  const pulses: { dot: Mesh; name: WireName; start: number; ms: number }[] = []
  const dotShape = new SphereGeometry(0.05, 20, 14)

  /* ---- The place the motion sensor watches ---- */

  const zonePaint = new MeshBasicMaterial({
    color: 0x22c7bd,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  })
  const zone = new Mesh(new CircleGeometry(3.9, 48, Math.PI * 1.5 - 0.35, 1.3), zonePaint)
  zone.rotation.x = -Math.PI / 2
  zone.position.set(-1.95, 0.018, BACK)
  // Only what lies in the room.
  zonePaint.clippingPlanes = [
    new Plane(new Vector3(0, 0, -1), HALF.z),
    new Plane(new Vector3(1, 0, 0), HALF.x),
    new Plane(new Vector3(-1, 0, 0), HALF.x),
  ]
  renderer.localClippingEnabled = true
  world.add(zone)

  /* ---- The visitor ---- */

  const visitor = new Group()
  const body = paint(0xf2f3f7, 0.62)
  const dark = paint(0x3a4157, 0.55)
  const limb = (x: number, y: number, long: number, wide: number, material: Material) => {
    const joint = new Group()
    joint.position.set(x, y, 0)
    add(new CylinderGeometry(wide, wide * 0.86, long, 16), material, [0, -long / 2, 0], joint)
    visitor.add(joint)
    return joint
  }
  const legs = [limb(-0.09, 0.8, 0.78, 0.062, dark), limb(0.09, 0.8, 0.78, 0.062, dark)]
  const arms = [limb(-0.215, 1.3, 0.56, 0.044, body), limb(0.215, 1.3, 0.56, 0.044, body)]
  add(new CylinderGeometry(0.175, 0.135, 0.56, 28), body, [0, 1.06, 0], visitor)
  add(
    new SphereGeometry(0.175, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    body,
    [0, 1.34, 0],
    visitor,
  ).scale.y = 0.42
  add(new SphereGeometry(0.135, 28, 20), body, [0, 1.565, 0], visitor)
  add(new RoundedBoxGeometry(0.17, 0.05, 0.05, 3, 0.02), dark, [0, 1.58, 0.115], visitor)
  world.add(visitor)
  const grip = new Mesh(
    new CylinderGeometry(0.34, 0.34, 1.8, 10),
    new MeshBasicMaterial({ visible: false }),
  )
  grip.position.y = 0.9
  visitor.add(grip)
  const targetPaint = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  const mark = new Mesh(new CylinderGeometry(0.16, 0.16, 0.012, 40), targetPaint)
  mark.position.y = 0.022
  world.add(mark)

  /* ---- Light ---- */

  const ambient = new AmbientLight(0xffffff, 0.2)
  const heaven = new HemisphereLight(0xcfe0ff, 0x30343f, 0.5)
  const sun = new DirectionalLight(0xffffff, 1)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.015
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 })
  // A weak light from the reader's side, without a shadow, so the wall with the parts is never black.
  const front = new DirectionalLight(0xffffff, 0.4)
  front.position.set(3, 4, 6)
  world.add(ambient, heaven, sun, sun.target, front)
  // Under the house: only its shadow.
  const under = new ShadowMaterial({ opacity: 0.25 })
  const ground = new Mesh(new PlaneGeometry(14, 14), under)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.145
  ground.receiveShadow = true
  world.add(ground)

  const NIGHT = { sky: new Color(0x141a33), disc: new Color(0xdfe5f5), sun: new Color(0x8ba4e8) }
  const NOON = { sky: new Color(0x9ccbfa), disc: new Color(0xfff3bf), sun: new Color(0xfff1d6) }
  const DUSK = new Color(0xf29a5c)
  const colour = new Color()

  /** How high the sun stands, and what that does to the light. */
  const light = (day: number, lit: number, isDark: boolean) => {
    const low = Math.max(0, 1 - Math.abs(day - 0.42) / 0.22)
    skyPaint.color
      .copy(NIGHT.sky)
      .lerp(NOON.sky, day)
      .lerp(DUSK, low * 0.6)
    discPaint.color.copy(NIGHT.disc).lerp(NOON.disc, day)
    disc.position.set(
      wx + mix(-0.45, 0.42, day),
      wy + mix(0.22, 0.24, day) - low * 0.3,
      BACK - 0.09,
    )
    sun.color.copy(
      colour
        .copy(NIGHT.sun)
        .lerp(NOON.sun, day)
        .lerp(DUSK, low * 0.55),
    )
    sun.position.set(mix(5.4, 0.2, day), mix(3.2, 7.4, day), -6.4)
    sun.target.position.set(0.5, 0, 0)
    sun.intensity = mix(0.7, 9, day ** 1.5)
    const room = mix(isDark ? 0.16 : 0.34, isDark ? 1.35 : 1.15, day)
    ambient.intensity = room * 0.3
    heaven.intensity = room * 0.95
    front.intensity = room * 0.8
    scene.environmentIntensity = room * 0.42 + lit * 0.1
    beam.intensity = lit * 11
    bulbPaint.emissiveIntensity = lit * 3.2
  }

  /* ---- Drawing ---- */

  const TAGS: Record<TagName, Vector3> = {
    motion: new Vector3(-1.95, 2.28, BACK),
    light: new Vector3(2.18, 2.44, BACK),
    board: new Vector3(-1.05, 1.72, BACK),
    lamp: new Vector3(1.0, 1.66, 0.35),
  }
  const spot = new Vector3()
  const eye = new Vector3()
  const look = new Vector3(-0.2, 0.86, 0)
  let distance = 12
  let introAt = -1
  let lit = 0
  let watched = 0
  let isDark = false
  const aim = { yaw: 0, tilt: 0 }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // The whole room fits, however narrow the picture is.
    distance = 12.7 * Math.max(1, 1.42 / camera.aspect)
    camera.updateProjectionMatrix()
  }

  const ray = new Raycaster()
  const plane = new Plane(new Vector3(0, 1, 0), 0)
  const cast = (x: number, y: number) => ray.setFromCamera(new Vector2(x, y), camera)

  return {
    resize,
    /** Lets the house rise: floor, walls, furniture, parts, and then the wires. */
    begin(time: number) {
      if (introAt >= 0) return false
      introAt = time
      return true
    },
    skipIntro() {
      introAt = 0
    },
    colours() {
      isDark = document.documentElement.classList.contains('dark')
      wallPaint.color.set(isDark ? 0x747b94 : 0xe8ebf3)
      floorPaint.color.set(isDark ? 0x8a7a6c : 0xddd2c5)
      edgePaint.color.set(isDark ? 0x3b4056 : 0xc6ccdc)
      rugPaint.color.set(isDark ? 0xb9bed0 : 0xf6f7fb)
      targetPaint.color.set(isDark ? 0xf1f2f7 : 0x171a26)
      under.opacity = isDark ? 0.28 : 0.12
    },
    pulse(name: WireName, time: number, ms = 700) {
      const dot = new Mesh(dotShape, new MeshBasicMaterial({ color: isDark ? 0xffffff : 0x171a26 }))
      dot.visible = false
      world.add(dot)
      pulses.push({ dot, name, start: time, ms })
    },
    /** Points a finger into the picture: on the visitor, on the floor, or on nothing. */
    pick(x: number, y: number): { visitor: boolean; floor: { x: number; z: number } | null } {
      cast(x, y)
      const visitorHit = ray.intersectObject(grip).length > 0
      const hit = ray.ray.intersectPlane(plane, spot)
      return { visitor: visitorHit, floor: hit ? { x: hit.x, z: hit.z } : null }
    },
    aim(yaw: number, tilt: number) {
      aim.yaw = yaw
      aim.tilt = tilt
    },
    draw(
      time: number,
      dt: number,
      state: RoomState,
      person: { x: number; z: number; face: number; stride: number; moving: number },
      goal: { x: number; z: number } | null,
    ) {
      const age = introAt < 0 ? 0 : introAt === 0 ? 1e6 : time - introAt
      const near = (rate: number) => 1 - Math.exp(-rate * dt)
      floor.position.y = -0.8 * (1 - ease(age / 800))
      walls.scale.y = Math.max(0.001, ease((age - 260) / 1000))
      things.forEach((t, i) => {
        const s = ease((age - 760 - i * 110) / 700)
        t.scale.setScalar(Math.max(0.001, s))
        t.position.y = (1 - s) * 0.5
      })
      lamp.position.y = lampAt.y + (1 - ease((age - 900) / 700)) * 1.4
      lamp.visible = age > 900
      parts.forEach((p, i) => {
        p.visible = age > 1150 + i * 120
        p.position.z = BACK + 0.05 + (1 - ease((age - 1150 - i * 120) / 600)) * 1.2
      })
      wires.forEach(({ mesh, count }, i) => {
        const drawn = ease((age - 1650 - i * 180) / 900)
        mesh.geometry.setDrawRange(0, Math.floor((count * drawn) / 60) * 60)
      })

      lit = mix(lit, state.lamp ? 1 : 0, near(14))
      watched = mix(watched, state.motion ? 1 : 0, near(10))
      zonePaint.opacity = (0.05 + watched * 0.2) * ease((age - 1700) / 600)
      light(state.day, lamp.visible ? lit : 0, isDark)

      visitor.visible = age > 1500
      visitor.position.set(person.x, 0, person.z)
      visitor.rotation.y = person.face
      const swing = Math.sin(person.stride * 4.4) * 0.52 * person.moving
      legs[0]!.rotation.x = swing
      legs[1]!.rotation.x = -swing
      arms[0]!.rotation.set(-swing * 0.8, 0, -0.09)
      arms[1]!.rotation.set(swing * 0.8, 0, 0.09)
      visitor.position.y = Math.abs(Math.cos(person.stride * 4.4)) * 0.022 * person.moving
      if (goal) mark.position.set(goal.x, 0.022, goal.z)
      targetPaint.opacity = mix(targetPaint.opacity, goal ? 0.55 : 0, near(12))

      for (let i = pulses.length - 1; i >= 0; i--) {
        const { dot, name, start, ms } = pulses[i]!
        const t = (time - start) / ms
        if (t >= 1) {
          world.remove(dot)
          dot.material = targetPaint
          pulses.splice(i, 1)
        } else if (t >= 0) {
          dot.visible = true
          dot.position.copy(WIRES[name].way.getPointAt(t * t * (3 - 2 * t)))
        }
      }

      const yaw = 0.38 + aim.yaw - (1 - ease(age / 2600)) * 0.9
      const tilt = 0.46 + aim.tilt
      eye.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt))
      camera.position.copy(look).addScaledVector(eye, distance)
      camera.lookAt(look)
      renderer.render(scene, camera)
    },
    /** Where a name goes, in pixels of the picture. */
    tag(name: TagName) {
      spot.copy(TAGS[name]).project(camera)
      return {
        x: ((spot.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - spot.y) / 2) * canvas.clientHeight,
      }
    },
  }
}
export type RoomScene = Awaited<ReturnType<typeof createRoom>>
export const ROOM = { HALF, DOOR }
