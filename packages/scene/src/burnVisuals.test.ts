import { BoxGeometry, Mesh, MeshStandardMaterial, Sprite } from 'three'
import { describe, expect, it } from 'vitest'
import { BurnView, damageChar } from './burnVisuals'
import { setModelCharred } from './fireVisuals'

const chip = () => new Mesh(new BoxGeometry(0.02, 0.004, 0.007), new MeshStandardMaterial())
const smoke = (view: BurnView) => {
  let sum = 0
  view.root.traverse((o) => {
    if (o instanceof Sprite) sum += o.material.opacity
  })
  return sum
}

describe('smoke of an overloaded part', () => {
  it('smokes while hot, stops some seconds after it burned, and goes away on reset', () => {
    const view = new BurnView()
    const object = chip()
    view.update([{ id: 'u1', damage: { heat: 0.5, burnt: false }, object }])
    for (let i = 0; i < 20; i++) expect(view.tick(0.05)).toBe(true)
    expect(smoke(view)).toBeGreaterThan(0)
    view.update([{ id: 'u1', damage: { heat: 1, burnt: true }, object }])
    for (let i = 0; i < 200; i++) view.tick(0.05)
    expect(view.tick(0.05)).toBe(false)
    expect(smoke(view)).toBe(0)
    view.update([])
    expect(view.root.children).toHaveLength(0)
  })

  it('a burnt part is much darker than a hot one', () => {
    expect(damageChar(undefined)).toBe(0)
    expect(damageChar({ heat: 1, burnt: true })).toBeGreaterThan(
      damageChar({ heat: 0.9, burnt: false }),
    )
  })

  it('stays dark when another look puts the first material back', () => {
    const object = chip()
    const first = object.material
    setModelCharred(object, 0.8)
    object.material = first
    setModelCharred(object, 0.8)
    expect(object.material).not.toBe(first)
    setModelCharred(object, 0)
    expect(object.material).toBe(first)
  })
})
