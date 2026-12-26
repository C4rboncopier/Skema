import {
  Color,
  DataTexture,
  Euler,
  type Group,
  LinearFilter,
  type Material,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  RGBAFormat,
  SRGBColorSpace,
  type Texture,
  UnsignedByteType,
} from 'three'
import type { Vec3 } from './camera'

/** Lamps, moving pieces and dot screens of a model, by the names of its pieces. */
export interface ViewportModelPose {
  /** Brightness `0..1`: `do` is the piece `light_do`. */
  readonly lamps?: Readonly<Record<string, number>>
  /** Degrees about x, y and z, from how the piece was modelled. */
  readonly turns?: Readonly<Record<string, readonly [number, number, number]>>
  readonly dots?: ViewportDotScreen
}

/** A screen of single red dots, row by row from its top left; `1` = lit. */
export interface ViewportDotScreen {
  readonly cols: number
  readonly rows: number
  readonly lit: Uint8Array
  readonly brightness: number
}

/** Colours of lamps that are modelled as a dark chip; coloured lenses light up in their own. */
const LAMP_COLORS: Readonly<Record<string, string>> = {
  power: '#22c55e',
  beat: '#22c55e',
  flash: '#ffffff',
}
const LAMP_DEFAULT = '#ef4444'

function lampColor(key: string, base: Color): Color {
  const peak = Math.max(base.r, base.g, base.b)
  if (peak - Math.min(base.r, base.g, base.b) > 0.05) return base.clone().multiplyScalar(1 / peak)
  return new Color(LAMP_COLORS[key] ?? LAMP_DEFAULT)
}

function applyLamps(
  root: Group,
  lamps: ViewportModelPose['lamps'],
  clonedMaterials: Material[],
): void {
  root.traverse((obj) => {
    if (!(obj instanceof Mesh) || !obj.name.startsWith('light_')) return
    const key = obj.name.slice('light_'.length)
    const level = lamps?.[key]
    if (level === undefined && !obj.userData.skemaLamp) return
    if (!(obj.material instanceof MeshStandardMaterial)) return
    if (!obj.userData.skemaLamp) {
      const own = obj.material.clone()
      own.userData.skemaTintCloned = true
      clonedMaterials.push(own)
      obj.material = own
      obj.userData.skemaLamp = lampColor(key, own.color)
    }
    const material = obj.material as MeshStandardMaterial
    const lit = Math.min(1, Math.max(0, level ?? 0))
    material.emissive.copy(obj.userData.skemaLamp as Color)
    material.emissiveIntensity = lit > 0.01 ? 0.25 + lit * 1.35 : 0
  })
}

const turnQuat = new Quaternion()
const turnEuler = new Euler()
const RAD = Math.PI / 180

function applyTurns(root: Group, turns: ViewportModelPose['turns']): void {
  root.traverse((obj) => {
    const turn = turns?.[obj.name]
    if (!turn && !obj.userData.skemaRestQuat) return
    obj.userData.skemaRestQuat ??= obj.quaternion.clone()
    const [x, y, z] = turn ?? [0, 0, 0]
    turnQuat.setFromEuler(turnEuler.set(x * RAD, y * RAD, z * RAD))
    obj.quaternion.copy(obj.userData.skemaRestQuat as Quaternion).multiply(turnQuat)
  })
}

/** Pixels per dot. */
const DOT_PX = 16
const DOT_OFF: Vec3 = [74, 42, 40]
const DOT_ON: Vec3 = [255, 48, 36]
const DOT_BACK: Vec3 = [27, 27, 30]

/** The picture of a dot screen: round dots on a dark block. */
export function dotScreenRgba(dots: ViewportDotScreen, target?: Uint8Array): Uint8Array {
  const width = dots.cols * DOT_PX
  const rgba = target ?? new Uint8Array(width * dots.rows * DOT_PX * 4)
  const level = 0.35 + 0.65 * Math.min(1, Math.max(0, dots.brightness))
  const half = (DOT_PX - 1) / 2
  for (let y = 0; y < dots.rows * DOT_PX; y++) {
    for (let x = 0; x < width; x++) {
      const at = Math.floor(y / DOT_PX) * dots.cols + Math.floor(x / DOT_PX)
      const lit = dots.lit[at] === 1
      // The rim of a dot is one pixel soft.
      const inside = Math.min(
        1,
        Math.max(0, DOT_PX * 0.4 - Math.hypot((x % DOT_PX) - half, (y % DOT_PX) - half)),
      )
      const to = (y * width + x) * 4
      for (let c = 0; c < 3; c++) {
        const dot = lit ? DOT_ON[c]! * level : DOT_OFF[c]!
        rgba[to + c] = Math.round(DOT_BACK[c]! + (dot - DOT_BACK[c]!) * inside)
      }
      rgba[to + 3] = 255
    }
  }
  return rgba
}

function applyDots(
  root: Group,
  dots: ViewportDotScreen | undefined,
  clonedMaterials: Material[],
  ownedTextures: Texture[],
): void {
  const screen = root.getObjectByName('screen')
  if (!(screen instanceof Mesh) || !(screen.material instanceof MeshStandardMaterial)) return
  let texture = screen.userData.skemaDots as DataTexture | undefined
  if (!dots && !texture) return
  if (!texture) {
    const { cols, rows } = dots!
    texture = new DataTexture(
      new Uint8Array(cols * rows * DOT_PX * DOT_PX * 4),
      cols * DOT_PX,
      rows * DOT_PX,
      RGBAFormat,
      UnsignedByteType,
    )
    texture.magFilter = LinearFilter
    texture.minFilter = LinearFilter
    texture.colorSpace = SRGBColorSpace
    ownedTextures.push(texture)
    screen.userData.skemaDots = texture
    const material = screen.material.clone()
    clonedMaterials.push(material)
    material.map = texture
    material.emissive.set('#ffffff')
    material.emissiveMap = texture
    screen.material = material
  }
  const size = { cols: texture.image.width / DOT_PX, rows: texture.image.height / DOT_PX }
  dotScreenRgba(
    dots ?? { ...size, lit: new Uint8Array(0), brightness: 0 },
    texture.image.data as Uint8Array,
  )
  texture.needsUpdate = true
  ;(screen.material as MeshStandardMaterial).emissiveIntensity = dots ? 1.3 : 0
}

/** Shows a part's lamps, moving pieces and dot screen; without a pose they go back to rest. */
export function applyModelPose(
  root: Group,
  pose: ViewportModelPose | undefined,
  clonedMaterials: Material[],
  ownedTextures: Texture[],
): void {
  applyLamps(root, pose?.lamps, clonedMaterials)
  applyTurns(root, pose?.turns)
  applyDots(root, pose?.dots, clonedMaterials, ownedTextures)
}

export function modelPosesEqual(
  a: ViewportModelPose | undefined,
  b: ViewportModelPose | undefined,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  if (JSON.stringify([a.lamps, a.turns]) !== JSON.stringify([b.lamps, b.turns])) return false
  if (a.dots === b.dots) return true
  if (!a.dots || !b.dots || a.dots.brightness !== b.dots.brightness) return false
  const other = b.dots.lit
  return a.dots.lit.length === other.length && a.dots.lit.every((v, i) => v === other[i])
}
