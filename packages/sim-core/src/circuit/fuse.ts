import { solveCircuit, type NetSolverInput } from './netSolver'

/** What a fuse feeds: the current its resistors and LEDs draw, and where its other loads hang. */
export interface FuseLoad {
  /** Amps through resistors and LEDs behind the fuse; `Infinity` for a short circuit. */
  readonly circuitA: number
  /** Pins (`part:pin`) behind the fuse, to add what motors and boards take. */
  readonly pins: ReadonlySet<string>
}

/**
 * What hangs behind a fuse (pins `1` and `2`). The circuit is solved with the fuse taken out, which
 * shows the side with the supply; then that supply is put on the other side to see what it takes.
 */
export function fuseLoad(input: NetSolverInput, fuseId: string): FuseLoad | null {
  const open: NetSolverInput = {
    ...input,
    burntParts: new Set([...(input.burntParts ?? []), fuseId]),
  }
  const apart = solveCircuit(open)
  const volts = (pinId: string) => {
    const net = apart.getPinNet(fuseId, pinId)
    return net?.level === 'high' && net.drivers.some((d) => d.kind === 'vcc') ? net.voltage : null
  }
  const [v1, v2] = [volts('1'), volts('2')]
  // Two supplies, or none: nothing runs through it one way.
  if ((v1 === null) === (v2 === null)) return null
  const loadPin = v1 === null ? '1' : '2'
  const net = apart.getPinNet(fuseId, loadPin)
  if (!net) return null
  const pins = new Set(net.pins.map((p) => `${p.partInstanceId}:${p.pinId}`))
  if (net.drivers.some((d) => d.kind === 'gnd')) return { circuitA: Infinity, pins }
  // Fed on the load side of the open fuse, so that what is before the fuse does not count.
  const neighbour = net.pins.find((p) => p.partInstanceId !== fuseId)
  if (!neighbour) return { circuitA: 0, pins }
  const fed = solveCircuit({
    ...open,
    pinDrivers: [
      ...(input.pinDrivers ?? []),
      { ...neighbour, mode: 'output_high', voltage: (v1 ?? v2)!, supply: true },
    ],
  })
  const fedNet = fed.getPinNet(fuseId, loadPin)
  return { circuitA: fedNet ? fed.getNetCurrent(fedNet.id) : 0, pins }
}
