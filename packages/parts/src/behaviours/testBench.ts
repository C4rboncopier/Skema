import { partCatalog } from '../index'
import {
  computeForwardVector,
  DEFAULT_ENVIRONMENT_SAMPLE,
  EMPTY_WORLD_CONTEXT,
  type EnvironmentSample,
  type PartControlValues,
  type PinDriveOutput,
  type PinElectricalState,
  type WorldContext,
} from '../sdk'
import { createDefaultBehaviourRegistry } from './index'

/* For tests: one part on a bench supply, one step of the circuit at a time. */

const registry = createDefaultBehaviourRegistry()

export const high = (voltage = 5): PinElectricalState => ({
  level: 'high',
  digital: true,
  voltage,
})
export const low: PinElectricalState = { level: 'low', digital: false, voltage: 0 }
export const pwm = (duty: number, frequencyHz = 490, voltage = 5): PinElectricalState => ({
  ...high(voltage),
  pwmDuty: duty,
  frequencyHz,
})
/** What another part sees of a pin that a part drives like this. */
export function seen(drive: PinDriveOutput | undefined): PinElectricalState {
  if (!drive || drive.mode === 'input') return { level: 'floating', digital: null, voltage: null }
  if (drive.mode === 'input_pullup') return { level: 'pullup_high', digital: true, voltage: 5 }
  const { pwmDuty, frequencyHz } = drive
  return {
    ...(drive.mode === 'output_high' ? high(drive.voltage) : low),
    ...(pwmDuty === undefined ? {} : { pwmDuty }),
    ...(frequencyHz === undefined ? {} : { frequencyHz }),
  }
}

export interface Edge {
  pinId: string
  level: boolean
  /** Microseconds after the start of this step. */
  atUs: number
}

export interface Step {
  pins?: Record<string, PinElectricalState>
  controls?: PartControlValues
  env?: Partial<EnvironmentSample>
  edges?: Edge[]
  world?: Partial<WorldContext>
  dtMs?: number
}

export function bench(partId: string, properties: Record<string, unknown> = {}, tiltDeg = 0) {
  const manifest = partCatalog.get(partId)!
  const half = (tiltDeg * Math.PI) / 360
  const rotation = [Math.sin(half), 0, 0, Math.cos(half)] as const
  const rng = { next: () => 1, nextInt: (max: number) => max - 1 }
  const part = registry.get(partId)!.create({
    ...{ partInstanceId: 'p', partId, manifest, rng, rotation },
    properties: { ...manifest.properties, ...properties },
    position: [0, 0, 0],
    forward: computeForwardVector(rotation),
  })
  let ms = 0
  const step = ({ pins, controls = {}, env = {}, edges = [], world, dtMs = 1 }: Step = {}) => {
    const startUs = ms * 1000
    ms += dtMs
    const out = part.step({
      pins: { VCC: high(), GND: low, ...pins },
      pinEdges: edges.map(({ pinId, level, atUs }) => ({
        pinId,
        level,
        mode: level ? 'output_high' : 'output_low',
        timeNs: BigInt(Math.round((startUs + atUs) * 1000)),
      })),
      ...{ controls, rng, dtNs: BigInt(dtMs) * 1_000_000n, timeNs: BigInt(ms - dtMs) * 1_000_000n },
      environment: { ...DEFAULT_ENVIRONMENT_SAMPLE, ...env },
      world: { ...EMPTY_WORLD_CONTEXT, ...world },
    })
    const readings = (out.visual as { readings?: Record<string, unknown> }).readings ?? {}
    return { ...out, readings, lamps: out.visual?.lamps ?? {}, turns: out.visual?.turns ?? {} }
  }
  const skip = (n: number) => void (ms += n)
  return { step, skip, part }
}
