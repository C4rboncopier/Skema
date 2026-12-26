import type { RealNetPolicy, SensorCurveSpec } from '@skema/sim-core'
import type { HalMcu, SupportedMcu } from '@skema/emulators'
import type { BreadboardPinContact } from '@skema/parts/breadboard'
import type { CustomPartPackage } from '@skema/parts/custom'
import type { PartControlValues, PartVisualState } from '@skema/parts/sdk'
import type { PartPose } from '@skema/parts/mechanics'
import type { PartManifest } from '@skema/parts/types'
import type { PartInstance, Wire } from '@skema/project-format'
import type {
  BenchSupplyEvaluation,
  BenchSupplySettings,
  FireState,
  WaterState,
} from '@skema/sim-core'
import type { WorldProjectInput } from '@/services/worldService'

/**
 * Plain-data messages between the simulation store (main thread) and the simulation worker
 * (ADR-031). Everything here must survive `structuredClone`: no functions, no Vue proxies.
 */

export interface LivePinReading {
  readonly label: string
  readonly tone: 'high' | 'low' | 'pwm' | 'analog' | 'conflict' | 'floating'
}

export interface SimBoardLedState {
  power: boolean
  /** How brightly the board's own LED shines, 0..1. */
  l13: number
  /** Its colour, for a colour LED: red, green and blue, the strongest at 1. */
  rgb?: readonly [number, number, number]
  tx: boolean
  rx: boolean
}

/** The parts of a project the world simulation reads (environment, moving objects, room colliders). */
export type SimWorldInput = WorldProjectInput & {
  /** Simulated time of a live change, in nanoseconds (a decimal string). */
  readonly atNs?: string
}

/**
 * `rp2040` runs a .uf2 image on rp2040js; the AVR MCUs run Intel HEX on avr8js (ADR-044);
 * the `-hal` boards (ESP32, ESP8266, Uno R4) run a sketch compiled to WebAssembly against the Skema HAL and `pi` runs Python
 * on Pyodide, both as guest boards in their own worker (ADR-045..047).
 */
export type SimBoardMcu = SupportedMcu | 'rp2040' | HalMcu | 'pi'

export interface SimBoardConfig {
  readonly id: string
  readonly partId: string
  readonly mcu: SimBoardMcu
  /** Intel HEX firmware (AVR boards). */
  readonly hex: string
  /** UF2 firmware (RP2040 boards); `hex` is ignored when set. */
  readonly uf2?: Uint8Array
  /** HAL sketch compiled to WebAssembly (the `-hal` boards). */
  readonly wasm?: Uint8Array
  /** `main.py` (`pi`) and other files of the Pi, by absolute path. */
  readonly python?: string
  readonly files?: Readonly<Record<string, string>>
}

export interface SimSessionConfig {
  readonly seed: number
  readonly parts: readonly PartInstance[]
  readonly wires: readonly Wire[]
  /** Breadboard contacts from part transforms (computed on the main thread). */
  readonly contacts: readonly BreadboardPinContact[]
  /** Manifests of the part types in the project (library + custom). */
  readonly manifests: readonly PartManifest[]
  readonly boards: readonly SimBoardConfig[]
  /** Custom parts whose behaviour is "based on" a library part or a template. */
  readonly customBehaviours: readonly (Pick<CustomPartPackage, 'manifest' | 'meta'> & {
    /** `behaviour.js` of a script part (runs live in a sandbox worker, 7.9). */
    readonly behaviourScript?: string | null
  })[]
  readonly world: SimWorldInput
  readonly pressedButtons: readonly string[]
  readonly potRatios: Readonly<Record<string, number>>
  readonly benchSupplies: Readonly<Record<string, Partial<BenchSupplySettings>>>
  readonly switchPositions?: Readonly<Record<string, 0 | 1>>
  readonly dipStates?: Readonly<Record<string, readonly boolean[]>>
  readonly pressedKeypadKeys?: Readonly<Record<string, readonly string[]>>
  readonly touchedParts?: readonly string[]
  /** Start values of user-built parts' controls, by part (Custom Controls v1). */
  readonly controlValues?: Readonly<Record<string, PartControlValues>>
  /**
   * Real-internet bridge rules (Phase 8, ADR-077). Absent or `enabled: false` = every call stays
   * on the built-in broker and HTTP mock. The calls themselves go through the session's
   * `realNetTransport`.
   */
  readonly realNetwork?: RealNetPolicy
  /** Sensor curves saved in the project (Phase 8, 8.4). */
  readonly sensorCurves?: readonly SensorCurveSpec[]
}

/** How long **Tap card** keeps a card on the reader (simulated time). */
export const RFID_TAP_NS = 1_000_000_000n

/** What the user does with an RFID card while running. */
export type SimRfidAction =
  /** A quick tap: on the reader for one simulated second. */
  | { readonly kind: 'tap'; readonly readerId: string }
  /** On the reader until released. */
  | { readonly kind: 'hold'; readonly readerId: string }
  | { readonly kind: 'release' }
  /** Dragged in the 3D view; null = back to its place in the project. */
  | { readonly kind: 'move'; readonly position: readonly [number, number, number] | null }

export interface SimBadgeEvent {
  readonly partInstanceId: string
  readonly pinId: string
  readonly text: string
  readonly tone: 'high' | 'low' | 'info'
}

export interface SimUartChunk {
  readonly boardId: string
  readonly bytes: number[]
  /** Simulation time of each byte (same length as `bytes`). */
  readonly timesNs: bigint[]
}

/** One Wi-Fi router while running (NETWORK panel, 5.3/5.7). */
export interface SimRouterState {
  readonly id: string
  readonly ssid: string
  readonly enabled: boolean
  readonly connected: number
  /** Next or running outage (simulated time). */
  readonly outage: {
    readonly startNs: bigint
    readonly endNs: bigint
    readonly active: boolean
  } | null
}

/** One Wi-Fi board while running (NETWORK panel, board inspector). */
export interface SimStationState {
  readonly id: string
  readonly status:
    | 'idle'
    | 'connecting'
    | 'connected'
    | 'no_ap'
    | 'wrong_password'
    | 'connection_lost'
    | 'disconnected'
  readonly routerId: string | null
  readonly ssid: string | null
  readonly ip: string | null
  readonly rssiDbm: number | null
  readonly packetsIn: number
  readonly packetsOut: number
  /** The Disconnect switch is on. */
  readonly linkCut: boolean
  /** A wired device (Ethernet shield, 9.12): no signal, has a MAC address. */
  readonly wired?: boolean
  /** MAC address the sketch gave the Ethernet shield (`aa:bb:cc:dd:ee:ff`). */
  readonly mac?: string | null
}

/** One topic of the built-in broker's tree. */
export interface SimTopicState {
  readonly topic: string
  readonly payload: string
  readonly retained: boolean
  readonly atNs: bigint
  readonly count: number
}

export interface SimNetworkState {
  readonly routers: readonly SimRouterState[]
  readonly stations: readonly SimStationState[]
  readonly topics: readonly SimTopicState[]
  readonly clients: readonly string[]
}

/** One row of the packet inspector (5.5). */
export interface SimPacketRow {
  readonly seq: number
  readonly sentNs: bigint
  /** null = dropped / failed (red row). */
  readonly deliveredNs: bigint | null
  readonly from: string
  readonly to: string
  /** MQTT, HTTP, TCP, UDP or WIFI (association events). */
  readonly type: string
  readonly summary: string
  readonly size: number
  readonly retransmits: number
  readonly detail?: {
    readonly topic?: string
    readonly payload?: readonly number[]
    readonly qos?: number
    readonly retained?: boolean
    readonly method?: string
    readonly url?: string
    readonly status?: number
    readonly headers?: Readonly<Record<string, string>>
    /** Real-internet call (8.5): REAL badge in the packet inspector. */
    readonly real?: boolean
    readonly error?: string
    readonly elapsedMs?: number
    readonly incoming?: boolean
  }
}

/**
 * State posted by the worker at render rate and after every input. Sections that did not change
 * since the previous snapshot are left out (`undefined`); `badges` and `uart` only hold what is new.
 */
/** A part that gets more than it can take: smoking, or already burned out. */
export interface SimPartDamage {
  /** 0 to 1; at 1 the part is gone until the run starts again. */
  readonly heat: number
  readonly burnt: boolean
  /** Why, for messages: `20 V on VCC, and 7 V is the most it takes`. */
  readonly reason: string
  /** The pin that got too much. */
  readonly pinId: string
}

export interface SimSnapshot {
  /** Increases by one per snapshot; the store applies them in order. */
  readonly seq: number
  readonly simTimeNs: bigint
  /** Simulated ms per wall ms over the last ~300 ms while running; `undefined` = unchanged. */
  readonly realTimeRatio?: number
  readonly leds?: Record<string, number>
  readonly visuals?: Record<string, PartVisualState>
  readonly supplies?: Record<string, BenchSupplyEvaluation>
  readonly boardLeds?: Record<string, SimBoardLedState>
  readonly pinReadings?: Record<string, Record<string, LivePinReading>>
  readonly badges: SimBadgeEvent[]
  readonly uart: SimUartChunk[]
  /** Network state while a network exists; `undefined` = unchanged or none. */
  readonly network?: SimNetworkState
  /** Tanks, pots, hoses and puddles while the project has water; `undefined` = unchanged or none. */
  readonly water?: WaterState
  /** Fires and smoke while the project has some; `undefined` = unchanged or none. */
  readonly fire?: FireState
  /** Parts that a motor or a magnet moved from their place, by part id; `undefined` = unchanged. */
  readonly poses?: Record<string, PartPose>
  /** Parts that overheat or have burned out, by part id; `undefined` = unchanged. */
  readonly damage?: Record<string, SimPartDamage>
  /** Packet inspector rows logged since the previous snapshot. */
  readonly packets?: SimPacketRow[]
  /** Set when the simulation stopped because of an error (e.g. an emulator fault). */
  readonly error?: string
}
