import { z } from 'zod'

/**
 * The room conditions besides temperature, humidity, light and soil: what gas, barometer, sound,
 * UV and magnet sensors measure. One table, used by the file format, the room model, the sensor
 * sliders and the Room panel. A room or zone without a value has the `usual` one.
 */
export const AIR_FIELDS = {
  gasPpm: { label: 'Gas in the air', unit: 'ppm', min: 0, max: 5000, step: 10, usual: 400 },
  pressureHpa: { label: 'Air pressure', unit: 'hPa', min: 300, max: 1100, step: 1, usual: 1013 },
  soundDb: { label: 'Sound', unit: 'dB', min: 0, max: 120, step: 1, usual: 40 },
  uvIndex: { label: 'UV index', unit: '', min: 0, max: 15, step: 0.5, usual: 0 },
  magneticMt: { label: 'Magnetic field', unit: 'mT', min: 0, max: 50, step: 0.5, usual: 0 },
} as const

export type AirField = keyof typeof AIR_FIELDS
export type AirValues = Record<AirField, number>

export const AIR_FIELD_NAMES = Object.keys(AIR_FIELDS) as AirField[]

/** Schema of each condition: a number inside its range, or left out. */
export const airFieldsShape = Object.fromEntries(
  AIR_FIELD_NAMES.map((f) => [
    f,
    z.number().min(AIR_FIELDS[f].min).max(AIR_FIELDS[f].max).optional(),
  ]),
) as Record<AirField, z.ZodOptional<z.ZodNumber>>

/** Every condition of `values`, with the usual value where it has none. */
export function airValues(values: Partial<AirValues>): AirValues {
  return Object.fromEntries(
    AIR_FIELD_NAMES.map((f) => [f, values[f] ?? AIR_FIELDS[f].usual]),
  ) as AirValues
}
