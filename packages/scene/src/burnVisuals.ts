import {
  AdditiveBlending,
  Box3,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  RGBAFormat,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Object3D,
} from 'three'

/** A part that gets too much power: how hot it is (0 to 1), and whether it is gone. */
export interface ViewportDamage {
  readonly heat: number
  readonly burnt: boolean
}

/** How black a damaged part is drawn. */
export function damageChar(damage: ViewportDamage | undefined): number {
  if (!damage) return 0
  return damage.burnt ? 0.86 : Math.max(0, damage.heat - 0.4) * 0.5
}

const PUFFS = 16
const PUFF_LIFE_S = 1.7
/** The small flame when a part goes. */
const FLASH_S = 1.3
/** A burnt part goes on smoking for this long. */
const SMOKE_AFTER_S = 7

interface Burning {
  readonly root: Group
  readonly puffs: readonly Sprite[]
  readonly flash: Sprite
  readonly size: number
  damage: ViewportDamage
  burntForS: number
  ageS: number
}

function softDot(): DataTexture {
  const n = 64
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - 31.5, y - 31.5) / 31.5
      const a = r >= 1 ? 0 : (1 - r) ** 2 * (3 - 2 * (1 - r))
      data.set([255, 255, 255, Math.round(Math.min(1, a) * 255)], (y * n + x) * 4)
    }
  }
  const texture = new DataTexture(data, n, n, RGBAFormat)
  texture.minFilter = LinearFilter
  texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Smoke that rises from overloaded parts, and the flash when one burns out. */
export class BurnView {
  readonly root = new Group()
  readonly #dot = softDot()
  readonly #burning = new Map<string, Burning>()

  constructor() {
    this.root.name = 'skema-burning'
    this.root.raycast = () => {}
  }

  /** The parts that are hot or burnt now; `object` is the drawn part, for its place and size. */
  update(parts: readonly { id: string; damage: ViewportDamage; object: Object3D }[]): void {
    const seen = new Set<string>()
    for (const { id, damage, object } of parts) {
      seen.add(id)
      const known = this.#burning.get(id)
      if (known) {
        known.damage = damage
        continue
      }
      this.#burning.set(id, this.#start(object, damage))
    }
    for (const [id, burning] of this.#burning) {
      if (seen.has(id)) continue
      this.#end(burning)
      this.#burning.delete(id)
    }
  }

  #start(object: Object3D, damage: ViewportDamage): Burning {
    const box = new Box3().setFromObject(object)
    const size = box.getSize(new Vector3())
    const root = new Group()
    box.getCenter(root.position)
    root.position.y = box.max.y
    const sprite = (color: string, additive: boolean) => {
      const s = new Sprite(
        new SpriteMaterial({
          map: this.#dot,
          color: new Color(color),
          transparent: true,
          depthWrite: false,
          opacity: 0,
          ...(additive ? { blending: AdditiveBlending } : {}),
        }),
      )
      s.raycast = () => {}
      root.add(s)
      return s
    }
    const puffs = Array.from({ length: PUFFS }, () => sprite('#8b8f98', false))
    const flash = sprite('#ff9a3c', true)
    flash.position.y = 0.006
    this.root.add(root)
    return {
      root,
      puffs,
      flash,
      size: Math.min(0.05, Math.max(0.006, Math.max(size.x, size.z) * 0.5)),
      damage,
      burntForS: 0,
      ageS: 0,
    }
  }

  #end(burning: Burning): void {
    this.root.remove(burning.root)
    for (const s of [...burning.puffs, burning.flash]) s.material.dispose()
  }

  /** Moves the smoke on; true while something moves. */
  tick(dtS: number): boolean {
    let moving = false
    for (const b of this.#burning.values()) {
      b.ageS += dtS
      if (b.damage.burnt) b.burntForS += dtS
      const left = b.damage.burnt ? Math.max(0, 1 - b.burntForS / SMOKE_AFTER_S) : 1
      const amount = b.damage.burnt ? left : Math.min(1, b.damage.heat * 1.4)
      b.puffs.forEach((puff, i) => {
        const cycle = b.ageS / PUFF_LIFE_S + i / PUFFS
        const t = cycle % 1
        const seed = i * 2.399 + Math.floor(cycle) * 1.7
        const drift = b.size * (0.35 + t * 0.9)
        puff.position.set(
          Math.cos(seed) * drift * 0.6 + t * t * 0.012,
          t * 0.085 * (0.8 + 0.4 * Math.abs(Math.sin(seed * 3))),
          Math.sin(seed) * drift * 0.6,
        )
        puff.scale.setScalar(b.size * 0.8 + 0.006 + t * 0.03)
        const born = b.ageS > (i / PUFFS) * 0.4 ? 1 : 0
        puff.material.opacity = born * amount * 0.5 * Math.min(1, t * 8) * (1 - t) ** 1.3
        puff.material.color.setScalar(b.damage.burnt ? 0.2 + t * 0.25 : 0.55)
      })
      const spark = b.damage.burnt && b.burntForS < FLASH_S ? 1 - b.burntForS / FLASH_S : 0
      const flicker = spark * (0.6 + 0.4 * Math.sin(b.burntForS * 95))
      b.flash.material.opacity = flicker
      b.flash.scale.set(b.size * 2.4 + 0.008, (b.size * 2 + 0.02) * (0.7 + 0.3 * flicker), 1)
      if (left > 0) moving = true
    }
    return moving
  }

  dispose(): void {
    this.update([])
    this.#dot.dispose()
  }
}
