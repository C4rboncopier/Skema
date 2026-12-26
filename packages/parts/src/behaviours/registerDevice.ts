import type { SimQuat } from '../sdk'

/** A register file behind an I2C address: a write sets the pointer then stores, a read walks on. */
export abstract class RegisterDevice {
  #pointer = 0

  /** Bits of the first byte that address a register (HTS221 and LPS25H use bit 7 as auto-increment). */
  protected readonly pointerMask: number = 0x7f

  write(data: Uint8Array, timeNs: bigint): void {
    if (data.length === 0) return
    this.#pointer = data[0]! & this.pointerMask
    if (data.length > 1) this.store(this.#pointer, data.subarray(1), timeNs)
  }

  read(timeNs: bigint): number {
    const reg = this.#pointer
    this.#pointer = (this.#pointer + 1) & 0xff
    return this.fetch(reg, timeNs) & 0xff
  }

  /** The register pointer (the register the next read returns). */
  get pointer(): number {
    return this.#pointer
  }

  reset(): void {
    this.#pointer = 0
  }

  protected abstract store(reg: number, data: Uint8Array, timeNs: bigint): void
  protected abstract fetch(reg: number, timeNs: bigint): number
}

/** A number as a signed 16-bit register value. */
export function s16(value: number): number {
  const v = Math.round(value)
  return Math.max(-32768, Math.min(32767, v)) & 0xffff
}

/** `R^T v` for the part rotation `q` (Three.js axes: x right, y up, z towards the viewer). */
export function toBody(q: SimQuat, v: readonly [number, number, number]): [number, number, number] {
  const [x, y, z, w] = q
  const [vx, vy, vz] = v
  // conjugate rotation: v' = v + 2w(-q x v) + 2(-q) x ((-q) x v)
  const nx = -x
  const ny = -y
  const nz = -z
  const tx = 2 * (ny * vz - nz * vy)
  const ty = 2 * (nz * vx - nx * vz)
  const tz = 2 * (nx * vy - ny * vx)
  return [
    vx + w * tx + (ny * tz - nz * ty),
    vy + w * ty + (nz * tx - nx * tz),
    vz + w * tz + (nx * ty - ny * tx),
  ]
}
