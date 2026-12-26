/**
 * How a wire joins a pin that has no header or hole (Wire Joints v1): the pins of these parts sit
 * at the tip of a loose lead or in the opening of a screw terminal, and their `pin_` node points
 * the way the wire leaves. Every other pin takes a Dupont end.
 */

/** `lead`: soldered to a loose wire under a heat-shrink sleeve. `screw`: bare tip in a terminal. */
export type WireJointKind = 'lead' | 'screw'

const ALL = '*'

const LOOSE_LEAD_PINS: Readonly<Record<string, readonly string[] | typeof ALL>> = {
  battery_18650: ALL,
  battery_9v: ALL,
  battery_aa_2x: ALL,
  button_arcade: ALL,
  electromagnet: ALL,
  fan_5v_40mm: ALL,
  float_switch: ALL,
  motor_130: ALL,
  motor_n20: ALL,
  motor_vibration: ALL,
  pulse_sensor: ALL,
  pump_mini: ALL,
  switch_rocker: ALL,
  solar_panel_6v: ALL,
  solenoid_lock_12v: ALL,
  tt_motor: ALL,
  water_flow_sensor: ALL,
  water_valve_12v: ALL,
}

/** The three screws of each relay on a board. */
const relayScrews = (count: number) =>
  Array.from({ length: count }, (_, i) => [`COM${i + 1}`, `NO${i + 1}`, `NC${i + 1}`]).flat()

const SCREW_PINS: Readonly<Record<string, readonly string[] | typeof ALL>> = {
  base_esp32_38: ['TERM_VIN', 'TERM_GND'],
  base_nodemcu: ['TERM_VIN', 'TERM_GND'],
  // Binding posts clamp a bare wire the same way.
  bench_psu: ALL,
  button_estop: ALL,
  driver_pca9685: ['TERM_V', 'TERM_GND'],
  driver_tb6600: ALL,
  hat_motor_pca9685: ['VM', 'VM_GND', 'M1_A', 'M1_B', 'M2_A', 'M2_B'],
  hat_relay_3ch: [
    ...['K1_COM', 'K1_NO', 'K1_NC'],
    ...['K2_COM', 'K2_NO', 'K2_NC'],
    ...['K3_COM', 'K3_NO', 'K3_NC'],
  ],
  l298n: ['VS', 'GND', 'V5', 'OUT1', 'OUT2', 'OUT3', 'OUT4'],
  relay_1ch: ['COM', 'NO', 'NC'],
  relay_2ch: relayScrews(2),
  relay_4ch: relayScrews(4),
  relay_8ch: relayScrews(8),
  relay_ssr: ['OUT1', 'OUT2'],
  shield_cnc_v3: ['VMOT', 'VMOT_GND'],
  shield_motor_l293d: [
    ...['EXT_PWR_PLUS', 'EXT_PWR_GND'],
    ...['M1A', 'M1B', 'M2A', 'M2B', 'M3A', 'M3B', 'M4A', 'M4B'],
  ],
  shield_relay_4ch: [
    ...['K1_COM', 'K1_NO', 'K1_NC'],
    ...['K2_COM', 'K2_NO', 'K2_NC'],
    ...['K3_COM', 'K3_NO', 'K3_NC'],
    ...['K4_COM', 'K4_NO', 'K4_NC'],
  ],
}

/** The joint a wire makes at this pin, or `null` for the usual Dupont end. */
export function getWireJointKind(partId: string, pinId: string): WireJointKind | null {
  const has = (table: typeof LOOSE_LEAD_PINS) => {
    const pins = Object.hasOwn(table, partId) ? table[partId] : undefined
    return pins === ALL || (pins?.includes(pinId) ?? false)
  }
  if (has(LOOSE_LEAD_PINS)) return 'lead'
  if (has(SCREW_PINS)) return 'screw'
  return null
}
