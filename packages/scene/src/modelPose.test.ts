import { describe, expect, it } from 'vitest'
import {
  BoxGeometry,
  type DataTexture,
  Euler,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Texture,
} from 'three'
import { applyModelPose, dotScreenRgba, modelPosesEqual } from './modelPose'

const piece = (name: string, color = '#282828') => {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color }))
  mesh.name = name
  return mesh
}
const glow = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).emissiveIntensity
const setup = (...pieces: Mesh[]) => {
  const root = new Group()
  root.add(...pieces)
  const materials: Material[] = []
  const textures: Texture[] = []
  return {
    materials,
    textures,
    pose: (p?: Parameters<typeof applyModelPose>[1]) =>
      applyModelPose(root, p, materials, textures),
  }
}

describe('applyModelPose', () => {
  it('lights the named lamps, and puts them out when the run ends', () => {
    const lamp = piece('light_do')
    const other = piece('light_power')
    const { pose, materials } = setup(lamp, other)
    pose({ lamps: { do: 1 } })
    expect(glow(lamp)).toBeCloseTo(1.6)
    expect(materials).toHaveLength(1)
    pose({ lamps: { do: 0.5 } })
    expect(glow(lamp)).toBeCloseTo(0.925)
    pose()
    expect(glow(lamp)).toBe(0)
  })

  it('lights a coloured lens in its own colour and a dark chip in the usual one', () => {
    const yellow = piece('light_yellow', '#a57705')
    const power = piece('light_power')
    const { pose } = setup(yellow, power)
    pose({ lamps: { yellow: 1, power: 1 } })
    const y = (yellow.material as MeshStandardMaterial).emissive
    expect([y.r > 0.9, y.g > 0.3, y.b < 0.1]).toEqual([true, true, true])
    const p = (power.material as MeshStandardMaterial).emissive
    expect(p.g).toBeGreaterThan(p.r)
  })

  it('turns a piece from how it was modelled, and back', () => {
    const stick = piece('anim_stick')
    stick.rotation.y = 0.5
    const rest = stick.quaternion.clone()
    const { pose } = setup(stick)
    pose({ turns: { anim_stick: [20, 0, 0] } })
    pose({ turns: { anim_stick: [20, 0, 0] } })
    expect(stick.quaternion.angleTo(rest)).toBeCloseTo((20 * Math.PI) / 180)
    pose()
    expect(stick.quaternion.angleTo(rest)).toBeCloseTo(0)
    expect(new Euler().setFromQuaternion(stick.quaternion).y).toBeCloseTo(0.5)
  })

  it('draws a dot screen from its top left dot', () => {
    const lit = new Uint8Array(6)
    lit[1] = 1 // first row, second dot
    const rgba = dotScreenRgba({ cols: 3, rows: 2, lit, brightness: 1 })
    const red = (col: number, row: number) => rgba[((row * 16 + 8) * 48 + col * 16 + 8) * 4]
    expect(red(1, 0)).toBe(255)
    expect(red(0, 0)).toBe(74)
    expect(red(1, 1)).toBe(74)
  })

  it('keeps one texture for a screen and clears it when the run ends', () => {
    const screen = piece('screen')
    const { pose, textures } = setup(screen)
    const dots = { cols: 2, rows: 2, lit: new Uint8Array([1, 0, 0, 0]), brightness: 1 }
    pose({ dots })
    pose({ dots: { ...dots, lit: new Uint8Array([0, 1, 0, 0]) } })
    expect(textures).toHaveLength(1)
    pose()
    const data = (textures[0] as DataTexture).image.data as Uint8Array
    expect(Math.max(...data.filter((_, i) => i % 4 === 0))).toBe(74)
    expect(glow(screen)).toBe(0)
  })
})

describe('modelPosesEqual', () => {
  it('compares what is shown, not the objects', () => {
    const dots = () => ({ cols: 2, rows: 1, lit: new Uint8Array([1, 0]), brightness: 1 })
    expect(modelPosesEqual({ dots: dots() }, { dots: dots() })).toBe(true)
    expect(modelPosesEqual({ lamps: { a: 1 } }, { lamps: { a: 0 } })).toBe(false)
    expect(modelPosesEqual(undefined, { lamps: { a: 0 } })).toBe(false)
  })
})
