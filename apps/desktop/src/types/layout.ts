import type { CameraPreset, PinRef, Transform } from '@skema/project-format'
import type { Vec3, ViewportPinPick } from '@skema/scene'

/** What the panel on the right shows. `selection` follows what is picked in the scene. */
export type SidePanel = 'selection' | 'room' | 'network' | 'assistant'
/** Tabs of a selected part. `about` holds its settings and pins. */
export type PartTab = 'code' | 'serial' | 'terminal' | 'camera' | 'about'
/** What the strip under the scene shows. */
export type StripTab = 'map' | 'timeline' | 'messages' | 'plot' | 'checks'
/** The parts drawer on the scene: the library, or parts shared by other people. */
export type PartsTab = 'library' | 'community'
/** Tabs of the Settings dialog (File → Settings…, Ctrl+,). */
export type SettingsSection = 'compilers' | 'ai' | 'graphics' | 'privacy' | 'account' | 'hardware'
export type ViewportTool = 'hand' | 'select' | 'move' | 'rotate' | 'wire'
export type ViewMode = '3d' | 'breadboard' | 'split' | 'dashboard'
export type CameraPresetId = CameraPreset

export interface DraftWireState {
  from: PinRef
  bends3d: Vec3[]
  color: string
}

export type HoveredWirePin = ViewportPinPick

export interface LayoutPreferences {
  sideWidth: number
  sideCollapsed: boolean
  stripHeight: number
  stripCollapsed: boolean
  stripTab: StripTab
  /** The mouse hints on the scene were shown once. */
  hintsSeen: boolean
  /** The Breadboard view in its own neat arrangement instead of the places in 3D. */
  breadboardArranged: boolean
  /** Text bubbles over pins during a run. */
  bubbles: boolean
}

export type CameraRequest =
  | { kind: 'preset'; preset: CameraPresetId; seq: number }
  | { kind: 'focus'; target: [number, number, number]; distanceM?: number; seq: number }
  | { kind: 'home'; seq: number }

export interface PlacingLandingPose {
  position: Vec3
  yawRad: number
  /** Full rotation when the place decides it (the sensor holder of a water tank). */
  rotation?: Transform['rotation']
}

export interface PlacingState {
  partId: string
  rotationY: number
  clientX: number
  clientY: number
  freeSnap: boolean
}

export interface QuickPlaceRequest {
  partId: string
  seq: number
}

export interface LiveTransformState {
  partId: string
  transform: Transform
}

export interface HoveredPinTarget {
  partInstanceId: string
  pinId: string
}

export interface EditorProblem {
  id: string
  partInstanceId?: string
  wireId?: string
  source?: 'model' | 'compiler' | 'erc' | 'wiring'
  file?: string
  line?: number
  column?: number
  severity: 'error' | 'warning'
  message: string
}
