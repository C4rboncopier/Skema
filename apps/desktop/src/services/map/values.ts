import type { PartVisualState } from '@skema/parts/sdk'

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

/** What a part is doing, in a word or two, for the text under its station. */
export function visualText(visual: PartVisualState | undefined): string {
  switch (visual?.kind) {
    case 'led':
      return visual.brightness <= 0.01
        ? 'Off'
        : visual.brightness >= 0.95
          ? 'On'
          : `${Math.round(visual.brightness * 100)}%`
    case 'rgb': {
      const lit = (['r', 'g', 'b'] as const).filter((c) => visual[c] > 0.05)
      return lit.length === 0 ? 'Off' : 'On'
    }
    case 'servo':
      return `${Math.round(visual.angleDeg)}°`
    case 'relay':
      return visual.energized ? 'On' : 'Off'
    case 'relay_bank':
      return `${visual.energized.filter(Boolean).length} of ${visual.energized.length} on`
    case 'buzzer':
      return visual.active ? `${whole.format(visual.frequencyHz)} Hz` : 'Silent'
    case 'motor':
      return Math.abs(visual.rpm) < 1 ? 'Stopped' : `${whole.format(Math.abs(visual.rpm))} rpm`
    case 'solenoid':
      return visual.retracted ? 'Open' : 'Closed'
    case 'transistor':
      return visual.on ? 'On' : 'Off'
    case 'driver':
    case 'motor_shield':
    case 'logic':
      return visual.powered ? 'Powered' : 'No power'
    case 'oled':
      return visual.displayOn ? 'Showing' : 'Blank'
    case 'lcd':
      return 'Showing'
    case 'neopixel': {
      let lit = 0
      for (let i = 0; i < visual.pixelsRgb.length; i += 3) {
        if (visual.pixelsRgb[i]! + visual.pixelsRgb[i + 1]! + visual.pixelsRgb[i + 2]! > 0) lit++
      }
      return `${lit} of ${visual.pixelCount} lit`
    }
    case 'script':
      return 'Script stopped'
    default:
      return ''
  }
}
