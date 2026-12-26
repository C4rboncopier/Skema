import type { PartPin } from '@skema/parts'

/** Dot colour of a pin: the colour of the signal it carries (DESIGN.md, "Signal colours"). */
export function pinDotClass(pin: Pick<PartPin, 'type'>): string {
  switch (pin.type) {
    case 'power':
      return 'bg-signal-power'
    case 'gnd':
      return 'bg-signal-ground'
    case 'digital':
    case 'pwm':
      return 'bg-signal-output'
    case 'analog':
    case 'onewire':
      return 'bg-signal-input'
    case 'i2c':
    case 'spi':
    case 'uart':
      return 'bg-signal-bus'
    case 'ethernet':
      return 'bg-signal-network'
    default:
      return 'bg-skema-border-strong'
  }
}

/** The same colour as a ring, for pins drawn as map stations. */
export function pinRingClass(pin: Pick<PartPin, 'type'>): string {
  return RINGS[pinDotClass(pin)]!
}

// Written out so that Tailwind finds the class names.
const RINGS: Readonly<Record<string, string>> = {
  'bg-signal-power': 'border-signal-power',
  'bg-signal-ground': 'border-signal-ground',
  'bg-signal-output': 'border-signal-output',
  'bg-signal-input': 'border-signal-input',
  'bg-signal-bus': 'border-signal-bus',
  'bg-signal-network': 'border-signal-network',
  'bg-skema-border-strong': 'border-skema-border-strong',
}
