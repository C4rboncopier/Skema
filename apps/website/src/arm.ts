import {
  AmbientLight,
  CircleGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  RingGeometry,
  Scene,
  ShadowMaterial,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
  VSMShadowMap,
  WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'meshoptimizer'
import { movedParts } from '@skema/parts/mechanics'
import type { MountablePart } from '@skema/parts/mounting'
import type { PartManifest } from '@skema/parts/types'
import base from '../../../packages/parts/src/mechanics/arm_closed_base/model.glb?url'
import shoulder from '../../../packages/parts/src/mechanics/arm_closed_shoulder/model.glb?url'
import upper from '../../../packages/parts/src/mechanics/arm_closed_upper/model.glb?url'
import fore from '../../../packages/parts/src/mechanics/arm_closed_fore/model.glb?url'
import joint from '../../../packages/parts/src/actuators/arm_joint_nema17/model.glb?url'
import magnet from '../../../packages/parts/src/actuators/arm_tool_magnet/model.glb?url'
import disc from '../../../packages/parts/src/mechanics/steel_disc/model.glb?url'
import arm from './data/arm.json'
import { beside, type Point } from './route'
import { DISC, HOME, reach, type Joints } from './reach'

/*
 * The robot arm of the app: its models, the way its pieces hold each other, and the recorded run of its sketch.
 * It draws only when something moved.
 */

const MODELS: Record<string, string> = {
  arm_closed_base: base,
  arm_closed_shoulder: shoulder,
  arm_closed_upper: upper,
  arm_closed_fore: fore,
  arm_joint_nema17: joint,
  arm_tool_magnet: magnet,
}
const PARTS = arm.parts as unknown as MountablePart[]
const CATALOG = new Map((arm.catalog as unknown as PartManifest[]).map((m) => [m.id, m]))
/** From the table up: the order in which they settle onto each other. */
const ORDER = PARTS.map((p) => p.id)

const PICKED_MS = arm.lines[3]![0]!
const LEFT_MS = arm.lines[8]![0]!
export const RUN_MS = arm.ms

const RED = 0xff6266
const BLUE = 0x5aa2ff
const SPOT = 0.2
const spot = (deg: number) => {
  const a = (deg * Math.PI) / 180
  return new Vector3(SPOT * Math.cos(a), 0, SPOT * Math.sin(a))
}
const FROM = spot(-40)
const TO = spot(40)

export type StageName = 'ride' | 'map' | 'list' | 'end'

export interface ArmState {
  /** Time in the recorded run, or null while the arm follows the pointer. */
  runMs: number | null
  /** 0 = together, 1 = every piece away from the next. */
  apart: number
  /** Where the visitor points, from -1 to 1 in the stage. */
  pointer: { x: number; y: number } | null
  /** From the opening view (0) to the view beside the code (1). */
  near: number
  /** Joints without a signal, and whether the magnet has one: what a cut line does. */
  still: readonly boolean[]
  magnet: boolean
  /** The kind of part the visitor points at in the shopping list. */
  picked: string | null
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const settle = (t: number) => 1 - 2 ** (-10 * Math.min(1, Math.max(0, t)))

function recorded(ms: number): Joints {
  const at = Math.min(Math.max(ms / arm.frameMs, 0), arm.frames.length - 1)
  const [a, b] = [arm.frames[Math.floor(at)]!, arm.frames[Math.ceil(at)]!]
  return a.map((v, i) => mix(v, b[i]!, at % 1)) as unknown as Joints
}

/** A flat strip along a way on the table. */
function strip(points: readonly Point[], width: number, color: number): Mesh {
  const edge = [...beside(points, width / 2), ...beside(points, -width / 2).reverse()]
  const shape = new Shape(edge.map((p) => new Vector2(p.x, -p.y)))
  const mesh = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({ color }))
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

export async function createArm(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = VSMShadowMap
  const scene = new Scene()
  const camera = new PerspectiveCamera(26, 1, 0.05, 6)

  const surroundings = new PMREMGenerator(renderer)
  scene.environment = surroundings.fromScene(new RoomEnvironment(), 0.03).texture
  surroundings.dispose()
  const ambient = new AmbientLight(0xffffff, 0.2)
  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.position.set(0.5, 1.1, -0.35)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.radius = 5
  sun.shadow.blurSamples = 12
  sun.shadow.bias = -0.0006
  Object.assign(sun.shadow.camera, {
    left: -0.42,
    right: 0.42,
    top: 0.42,
    bottom: -0.42,
    near: 0.2,
    far: 2.4,
  })
  scene.add(ambient, sun)

  // The table: only a shadow, and a line between the two stations of the disc.
  const shade = new ShadowMaterial({ opacity: 0.2 })
  const ground = new Mesh(new PlaneGeometry(3, 3), shade)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = 0.0016
  ground.receiveShadow = true
  scene.add(ground)

  const bend = 0.05
  const far = FROM.x + bend
  const way: Point[] = [
    { x: FROM.x, y: FROM.z },
    { x: far, y: FROM.z + bend },
    { x: far, y: TO.z - bend },
    { x: TO.x, y: TO.z },
  ]
  const middle = { x: far, y: 0 }
  const red = strip([way[0]!, way[1]!, middle], 0.011, RED)
  const blue = strip([middle, way[2]!, way[3]!], 0.011, BLUE)
  red.position.y = 0.0004
  blue.position.y = 0.0004
  scene.add(red, blue)

  const ringPaint = new MeshBasicMaterial()
  const fillPaint = new MeshBasicMaterial()
  for (const place of [FROM, TO]) {
    const ring = new Mesh(new RingGeometry(0.026, 0.034, 64), ringPaint)
    const fill = new Mesh(new CircleGeometry(0.026, 64), fillPaint)
    for (const [mesh, y] of [
      [ring, 0.001],
      [fill, 0.0008],
    ] as const) {
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(place.x, y, place.z)
      scene.add(mesh)
    }
  }

  await MeshoptDecoder.ready
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const load = async (url: string) => {
    const { scene: model } = await loader.loadAsync(url)
    model.traverse((o) => {
      o.castShadow = true
      o.receiveShadow = true
    })
    return model
  }
  const kinds = [...new Set(PARTS.map((p) => p.partId))]
  const [discModel, ...models] = await Promise.all([
    load(disc),
    ...kinds.map((k) => load(MODELS[k]!)),
  ])
  const pieces = new Map<string, Group>()
  for (const p of PARTS) {
    const piece = models[kinds.indexOf(p.partId)]!.clone()
    pieces.set(p.id, piece)
    scene.add(piece)
  }
  scene.add(discModel!)

  // Which way each piece goes when the arm is taken apart, seen at home.
  const APART: Record<string, readonly [number, number, number]> = {
    'base-1': [0, 0, 0],
    'joint-base': [0, 0.05, 0],
    'shoulder-1': [0, 0.1, 0],
    'joint-shoulder': [0, 0.1, -0.085],
    'upper-1': [0, 0.16, -0.02],
    'joint-elbow': [0, 0.2, 0.075],
    'fore-1': [0.05, 0.215, 0],
    'magnet-1': [0.05, 0.13, 0],
  }

  const now = { apart: 0, runMs: 0, following: 1, near: 0, joints: [...HOME] as number[] }
  const target: ArmState = {
    runMs: null,
    apart: 0,
    pointer: null,
    near: 0,
    still: [false, false, false],
    magnet: true,
    picked: null,
  }
  /** How far each piece has come forward because it is picked in the list. */
  const forward = new Map(PARTS.map((p) => [p.id, 0]))
  let stage: StageName = 'ride'
  let introAt: number | null = null
  let waiting = true
  let frame = 0
  let before = 0
  let away = false

  const ray = new Raycaster()
  const table = new Plane(new Vector3(0, 1, 0), -0.05)
  const pointed = new Vector3()
  /** The joints that bring the magnet over the place the visitor points at. */
  const follow = (): Joints => {
    if (!target.pointer) return reach(-14, 95, 205)
    ray.setFromCamera(new Vector2(target.pointer.x, target.pointer.y), camera)
    if (!ray.ray.intersectPlane(table, pointed)) return reach(-14, 95, 205)
    const turn = (Math.atan2(pointed.z, pointed.x) * 180) / Math.PI
    const far = Math.min(238, Math.max(135, Math.hypot(pointed.x, pointed.z) * 1000))
    return reach(Math.min(115, Math.max(-115, turn)), 48, far)
  }

  const shift = new Vector3()
  const place = (joints: Joints, introMs: number | null) => {
    const angles = new Map(
      ['joint-base', 'joint-shoulder', 'joint-elbow'].map((id, i) => [id, joints[i]!]),
    )
    const moved = movedParts(PARTS, CATALOG, angles)
    for (const p of PARTS) {
      const piece = pieces.get(p.id)!
      const at = moved.get(p.id) ?? p.transform
      piece.position.set(...(at.position as [number, number, number]))
      piece.quaternion.set(...(at.rotation as [number, number, number, number]))
      if (now.apart > 0) piece.position.add(shift.set(...APART[p.id]!).multiplyScalar(now.apart))
      piece.position.add(
        shift.set(0.04, 0.01, -0.06).multiplyScalar(forward.get(p.id)! * now.apart),
      )
      if (introMs !== null) {
        const i = ORDER.indexOf(p.id)
        const t = settle((introMs - 110 * i) / 900)
        piece.position.y += (1 - t) * 0.75
        piece.visible = introMs > 110 * i
      } else piece.visible = !waiting
    }
  }

  /** How far each joint stands still, from 0 to 1. */
  const held = [0, 0, 0]

  const still = new Quaternion()
  const placeDisc = (ms: number) => {
    const works = target.magnet && !target.still.some(Boolean)
    const holds = works && ms >= PICKED_MS && ms < LEFT_MS && now.following < 0.02
    if (holds) {
      const tool = pieces.get('magnet-1')!
      discModel!.quaternion.copy(still)
      discModel!.position
        .set(0, -DISC / 1000, 0)
        .applyQuaternion(tool.quaternion)
        .add(tool.position)
    } else discModel!.position.copy(ms < PICKED_MS || !works ? FROM : TO).setY(0.0012)
  }

  // The page opens low and close; the reader rises to the view beside the code.
  const OPENING = { eye: new Vector3(1.12, 0.3, -0.5), look: new Vector3(0.03, 0.152, 0.015) }
  const CAMERAS: Record<StageName, { eye: Vector3; look: Vector3 }> = {
    ride: { eye: new Vector3(0.98, 0.62, -0.92), look: new Vector3(0.075, 0.125, 0.0) },
    map: { eye: new Vector3(1.0, 0.56, -0.95), look: new Vector3(0.06, 0.13, 0.0) },
    list: { eye: new Vector3(0.95, 0.5, -1.35), look: new Vector3(0.04, 0.27, 0) },
    end: { eye: new Vector3(0.98, 0.62, 0.92), look: new Vector3(0.09, 0.115, 0.02) },
  }
  const frameStage = () => {
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    // The arm keeps its size against the shorter side of the stage.
    const need = 24.5
    camera.fov = camera.aspect >= 1 ? need : Math.min(48, (need / camera.aspect) * 0.94)
    view()
    camera.updateProjectionMatrix()
  }
  const looked = new Vector3()
  function view() {
    const { eye, look } = CAMERAS[stage]
    const t = stage === 'ride' ? now.near * now.near * (3 - 2 * now.near) : 1
    camera.position.lerpVectors(OPENING.eye, eye, t)
    camera.lookAt(looked.lerpVectors(OPENING.look, look, t))
  }

  const draw = (time: number) => {
    frame = 0
    if (away) return
    const dt = Math.min(0.05, (time - before) / 1000 || 0.016)
    before = time
    const near = (rate: number) => 1 - Math.exp(-rate * dt)
    const introMs = introAt === null ? null : time - introAt
    if (introMs !== null && introMs > 110 * PARTS.length + 900) introAt = null

    const wanted = target.runMs
    now.following = mix(now.following, wanted === null ? 1 : 0, near(7))
    // A new run starts at its beginning; the arm does not go back the way it came.
    if (wanted !== null && now.runMs - wanted > 3000 && stage === 'map') now.runMs = wanted
    if (wanted !== null) now.runMs = mix(now.runMs, wanted, near(11))
    else if (now.following > 0.5) now.runMs = 0
    now.near = mix(now.near, target.near, near(8))
    if (stage === 'ride') view()
    now.apart = mix(now.apart, target.apart, near(6))
    if (now.apart < 0.0005) now.apart = 0
    let coming = false
    for (const p of PARTS) {
      const to = target.picked === p.partId ? 1 : 0
      const at = mix(forward.get(p.id)!, to, near(9))
      forward.set(p.id, Math.abs(at - to) < 0.002 ? to : at)
      coming ||= forward.get(p.id) !== to
    }

    const own = target.apart > 0 || now.apart > 0.01 ? HOME : follow()
    own.forEach((v, i) => (now.joints[i] = mix(now.joints[i]!, v, near(5))))
    const run = recorded(now.runMs)
    target.still.forEach((s, i) => (held[i] = mix(held[i]!, s ? 1 : 0, near(6))))
    const start = arm.frames[0]!
    held.forEach((h, i) => ((run as unknown as number[])[i] = mix(run[i]!, start[i]!, h)))
    if (now.following < 0.001) now.following = 0
    const joints = run.map((v, i) => mix(v, now.joints[i]!, now.following)) as unknown as Joints
    place(introMs === null ? joints : HOME, introMs)
    if (introMs !== null) now.joints = [...HOME]
    placeDisc(now.runMs)
    discModel!.visible = !waiting
    renderer.render(scene, camera)

    const moving =
      coming ||
      introAt !== null ||
      Math.abs(now.near - target.near) > 0.0005 ||
      held.some((h, i) => Math.abs(h - (target.still[i] ? 1 : 0)) > 0.002) ||
      Math.abs(now.apart - target.apart) > 0.001 ||
      (wanted !== null && (Math.abs(now.runMs - wanted) > 1 || now.following > 0)) ||
      (wanted === null && own.some((v, i) => Math.abs(v - now.joints[i]!) > 0.02))
    if (moving) wake()
  }
  const wake = () => {
    if (!frame && !away) frame = requestAnimationFrame(draw)
  }

  const colours = () => {
    const dark = document.documentElement.classList.contains('dark')
    ringPaint.color.set(dark ? 0xf1f2f7 : 0x171a26)
    fillPaint.color.set(dark ? 0x14161f : 0xf4f5f8)
    shade.opacity = dark ? 0.5 : 0.2
    scene.environmentIntensity = dark ? 0.62 : 0.58
    ambient.intensity = dark ? 0.1 : 0.2
    sun.intensity = 2
    wake()
  }
  colours()

  return {
    set(next: Partial<ArmState>) {
      Object.assign(target, next)
      wake()
    },
    /** Moves the view to another place of the page. */
    show(name: StageName) {
      stage = name
      // The light comes from behind the reader, so the shadow stays in the picture.
      sun.position.z = name === 'end' ? 0.35 : -0.35
      frameStage()
      wake()
    },
    resize() {
      frameStage()
      wake()
    },
    pause(value: boolean) {
      away = value
      if (!value) wake()
    },
    /** The first time it is seen: the pieces settle onto each other. Later on the page the arm is just there. */
    begin(withIntro: boolean) {
      if (!waiting) return
      waiting = false
      if (withIntro) introAt = performance.now()
      wake()
    },
    get ms() {
      return now.runMs
    },
    colours,
  }
}
export type Arm = Awaited<ReturnType<typeof createArm>>
