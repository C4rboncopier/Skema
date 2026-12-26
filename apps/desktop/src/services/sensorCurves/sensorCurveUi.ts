import {
  AIR_FIELDS,
  type AirField,
  type SensorCurveRecord,
  type SensorFieldName,
} from '@skema/project-format'
import { evaluateCurve } from '@skema/sim-core'

/**
 * What the sensor curve box in the Part inspector offers (Real Network UI v1, section E; 8.4):
 * which fields a sensor has, slider ranges, preset defaults and the preview line.
 */

export interface SensorFieldInfo {
  readonly field: SensorFieldName
  readonly label: string
  readonly unit: string
  readonly min: number
  readonly max: number
  readonly step: number
}

const TEMPERATURE: SensorFieldInfo = {
  field: 'temperatureC',
  label: 'Temperature',
  unit: '°C',
  min: -10,
  max: 50,
  step: 0.5,
}
const HUMIDITY: SensorFieldInfo = {
  field: 'humidityPct',
  label: 'Humidity',
  unit: '%',
  min: 0,
  max: 100,
  step: 1,
}
const LIGHT: SensorFieldInfo = {
  field: 'lightLux',
  label: 'Light',
  unit: 'lux',
  min: 0,
  max: 2000,
  step: 10,
}
const SOIL: SensorFieldInfo = {
  field: 'soilMoisturePct',
  label: 'Soil moisture',
  unit: '%',
  min: 0,
  max: 100,
  step: 1,
}

const air = (field: AirField): SensorFieldInfo => ({ ...AIR_FIELDS[field], field })

const GAS: SensorFieldInfo = { ...air('gasPpm'), label: 'Gas level', min: 300 }
const PRESSURE: SensorFieldInfo = { ...air('pressureHpa'), min: 900 }
const MAGNET = air('magneticMt')

/** Starting curves for gas: clean air is about 400 ppm, far below the middle of the range. */
const GAS_CURVES: Readonly<Record<Exclude<CurvePreset, 'none'>, SensorCurveRecord>> = {
  dayNight: { kind: 'dayNight', min: 400, max: 1200, peakHour: 14 },
  dryingSoil: { kind: 'dryingSoil', start: 3000, ratePerHour: 300, min: 400 },
  noise: { kind: 'noise', base: 450, amount: 50 },
  steps: {
    kind: 'steps',
    steps: [
      { atHour: 0, value: 400 },
      { atHour: 12, value: 1500 },
    ],
    loop: true,
  },
}

const FIELDS_BY_PART: Readonly<Record<string, readonly SensorFieldInfo[]>> = {
  dht22: [TEMPERATURE, HUMIDITY],
  dht11: [TEMPERATURE, HUMIDITY],
  hat_sense: [TEMPERATURE, HUMIDITY],
  soil_module: [SOIL],
  soil_probe: [SOIL],
  soil_capacitive: [SOIL],
  ldr: [LIGHT],
  ldr_module: [LIGHT],
  ldr_bare: [LIGHT],
  mq135: [GAS],
  // 400 ppm is clean air; the MQ-2 reads what is above it.
  mq2: [{ ...GAS, label: 'Gas level (400 = clean air)' }],
  mq3: [{ ...GAS, label: 'Gas level (400 = clean air)' }],
  mq7: [{ ...GAS, label: 'Gas level (400 = clean air)' }],
  ds18b20: [TEMPERATURE],
  lm35: [TEMPERATURE],
  tmp36: [TEMPERATURE],
  thermistor_ntc: [TEMPERATURE],
  bme280: [TEMPERATURE, HUMIDITY, PRESSURE],
  bmp280: [TEMPERATURE, PRESSURE],
  bh1750: [LIGHT],
  sound_sensor: [air('soundDb')],
  uv_ml8511: [air('uvIndex')],
  hall_a3144: [MAGNET],
  reed_switch: [MAGNET],
}

export function sensorFieldsOf(partId: string): readonly SensorFieldInfo[] {
  return FIELDS_BY_PART[partId] ?? []
}

export type CurvePreset = 'none' | SensorCurveRecord['kind']

export const CURVE_PRESETS: readonly { value: CurvePreset; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'dayNight', label: 'Day/night' },
  { value: 'dryingSoil', label: 'Drying soil' },
  { value: 'noise', label: 'Random noise' },
  { value: 'steps', label: 'Steps' },
]

export const DAY_LENGTHS: readonly { value: number; label: string }[] = [
  { value: 86400, label: '24 h' },
  { value: 3600, label: '1 h' },
  { value: 600, label: '10 min' },
  { value: 60, label: '1 min' },
]

/** A sensible starting curve for `preset` on `info`'s field. */
export function defaultCurve(
  preset: Exclude<CurvePreset, 'none'>,
  info: SensorFieldInfo,
): SensorCurveRecord {
  if (info.field === 'gasPpm') return GAS_CURVES[preset]
  const span = info.max - info.min
  const mid = info.min + span / 2
  switch (preset) {
    case 'dayNight':
      return info.field === 'lightLux'
        ? { kind: 'dayNight', min: 0, max: 1000, peakHour: 13 }
        : info.field === 'temperatureC'
          ? { kind: 'dayNight', min: 18, max: 30, peakHour: 14 }
          : { kind: 'dayNight', min: mid - span / 5, max: mid + span / 5, peakHour: 14 }
    case 'dryingSoil':
      return { kind: 'dryingSoil', start: 75, ratePerHour: 3, min: 5 }
    case 'noise':
      return { kind: 'noise', base: mid, amount: span / 20 }
    case 'steps':
      return {
        kind: 'steps',
        steps: [
          { atHour: 0, value: mid },
          { atHour: 12, value: mid + span / 5 },
        ],
        loop: true,
      }
  }
}

/** "0=20, 6.5=25" ↔ steps. Bad pairs are skipped. */
export function parseSteps(text: string): { atHour: number; value: number }[] {
  return text
    .split(/[,;\n]/)
    .map((pair) => pair.split('='))
    .filter((p) => p.length === 2)
    .map(([h, v]) => ({ atHour: Number(h!.trim()), value: Number(v!.trim()) }))
    .filter((s) => Number.isFinite(s.atHour) && s.atHour >= 0 && Number.isFinite(s.value))
    .sort((a, b) => a.atHour - b.atHour)
}

export function formatSteps(steps: readonly { atHour: number; value: number }[]): string {
  return steps.map((s) => `${s.atHour}=${s.value}`).join(', ')
}

/**
 * Points of the preview line: the next 24 curve hours from `nowHour`, scaled into a
 * `width`×`height` box using the field's slider range. Drying soil is drawn from its start.
 */
export function previewPoints(
  curve: SensorCurveRecord,
  info: SensorFieldInfo,
  nowHour: number,
  width = 200,
  height = 40,
  samples = 48,
): string {
  const pts: string[] = []
  const base = curve.kind === 'dryingSoil' ? 0 : nowHour
  for (let i = 0; i <= samples; i++) {
    const h = base + (24 * i) / samples
    const v = evaluateCurve(curve, h, 1, 'preview')
    const t = (Math.min(info.max, Math.max(info.min, v)) - info.min) / (info.max - info.min || 1)
    pts.push(`${((width * i) / samples).toFixed(1)},${(height - t * height).toFixed(1)}`)
  }
  return pts.join(' ')
}
