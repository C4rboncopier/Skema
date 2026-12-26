/** What the robot arm still does with a line cut, from the runs of the simulation in `page.json`. */
export interface CutLine {
  readonly id: string
  readonly moved: readonly boolean[]
  readonly carried: boolean
}
const JOINTS = ['base', 'shoulder', 'elbow']

export const ALL_WELL = 'Every line is connected. The arm carries the disc to the other station.'

export function whatHappens(line: CutLine): string {
  const stands = JOINTS.filter((_, i) => !line.moved[i])
  if (stands.length === 3) {
    return 'The shield is off the Uno. No joint moves and the magnet stays off.'
  }
  if (stands.length > 0) {
    return `The ${stands.join(' and the ')} joint stands still. The other two move, but the magnet never gets to the disc.`
  }
  if (line.carried) return ALL_WELL
  return line.id.includes('magnet')
    ? 'The magnet gets no power. The arm moves as before, and the disc stays where it is.'
    : 'The relay hears nothing from the Uno. The arm moves as before, and the disc stays where it is.'
}
