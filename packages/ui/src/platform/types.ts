export type PlatformOs = 'windows' | 'macos' | 'linux'

export interface FileDialogFilter {
  name: string
  extensions: string[]
}

export interface OpenFileDialogOptions {
  title?: string
  defaultPath?: string
  filters?: FileDialogFilter[]
}

export interface SaveFileDialogOptions {
  title?: string
  defaultPath?: string
  filters?: FileDialogFilter[]
}

export interface RecentFileCheck {
  path: string
  exists: boolean
}

export interface ToolchainStatus {
  ready: boolean
  avrVersion: string | null
  cliVersion: string | null
  offline: boolean
  error: string | null
}

export interface ToolchainProgress {
  stage: string
  percent: number
  message: string
}

/**
 * Downloadable compilers. `skema:zig` is Zig for ESP32 HAL builds (ADR-052); `esp32:esp32` is the
 * old arduino-cli ESP32 core, no longer used but still listed while installed so it can be removed.
 */
export type BoardCoreId = 'arduino:avr' | 'esp32:esp32' | 'rp2040:rp2040' | 'skema:zig'

export interface InstalledCoreInfo {
  id: BoardCoreId
  name: string
  version: string | null
  installed: boolean
  sizeBytes: number
  bundled: boolean
  approxDownloadMb: number
}

/** An Arduino library: built in, added by the user, or found in the Arduino library list. */
export interface ArduinoLibrary {
  name: string
  version: string
  author: string
  sentence: string
  website: string
  category: string
  /** `*`, `avr`, `esp32`, ...: the chips it says it is for. */
  architectures: string[]
  /** Comes with the app. */
  bundled: boolean
  /** Files to include in a sketch. */
  headers: string[]
  /** Example sketches, as paths. */
  examples: string[]
}

export interface CompileDiagnostic {
  file: string
  line: number
  column: number
  severity: 'error' | 'warning'
  message: string
}

export interface CompileSketchRequest {
  fqbn: string
  source: string
  sketchName?: string
}

export interface CompileSketchResult {
  success: boolean
  cached: boolean
  durationMs: number
  hex: string | null
  /** Base64 .uf2 image for RP2040 boards (they have no Intel HEX output; ADR-044). */
  uf2Base64?: string | null
  /** Base64 WebAssembly module for the ESP32 DevKit in HAL mode (bundled Zig; ADR-046). */
  wasmBase64?: string | null
  sizeBytes: number | null
  diagnostics: CompileDiagnostic[]
  stdout: string
  stderr: string
}

/** A model offered by an AI service (Settings, AI). */
export interface AiModelInfo {
  id: string
  displayName: string
  /** Whether the model can use tools. Missing when the service does not say. */
  tools?: boolean | null
}

/** Which AI service to ask, and the address of a server the person runs. */
export interface AiTarget {
  service: string
  url?: string
}

/** One message from the Rust stream relay. `event` carries a Messages API stream event. */
export type AiStreamMessage =
  | { requestId: string; kind: 'event'; data: Record<string, unknown> }
  | { requestId: string; kind: 'error'; data: string }
  | { requestId: string; kind: 'done'; data: null }

/** Facts about this Skema install for the Connect an AI dialog (ADR-060). */
export interface McpInfo {
  /** This executable; AI apps launch it with the argument `mcp`. */
  exePath: string
  /** A dev build: the path changes when it is rebuilt. */
  isDev: boolean
  claudeDesktopConfig: string | null
  /** False if the local server could not start. */
  running: boolean
}

/** A line from a connected AI app (`message`, JSON-RPC text) or a connection opening or closing. */
export interface McpEvent {
  kind: 'open' | 'message' | 'close'
  conn: number
  line: string | null
}

export interface Platform {
  readonly kind: 'desktop' | 'mock'
  readonly os: PlatformOs
  appVersion(): Promise<string>
  openFileDialog(options?: OpenFileDialogOptions): Promise<string | null>
  saveFileDialog(options?: SaveFileDialogOptions): Promise<string | null>
  readTextFile(path: string): Promise<string>
  readBinaryFile(path: string): Promise<Uint8Array>
  writeTextFile(path: string, contents: string): Promise<void>
  /** Write bytes to a path the user picked in a save dialog (e.g. a .skemapart export). */
  writeBinaryFile(path: string, contents: Uint8Array): Promise<void>
  getDefaultProjectsDir(): Promise<string | null>
  readAppDataTextFile(relativePath: string): Promise<string | null>
  writeAppDataTextFile(relativePath: string, contents: string): Promise<void>
  removeAppDataFile(relativePath: string): Promise<void>
  /** Binary app-data files; scope is limited in capabilities (e.g. `custom-parts/`). */
  readAppDataBinaryFile(relativePath: string): Promise<Uint8Array | null>
  writeAppDataBinaryFile(relativePath: string, contents: Uint8Array): Promise<void>
  /** File names (not paths) directly inside an app-data folder; empty if it does not exist. */
  listAppDataDir(relativePath: string): Promise<string[]>
  checkRecentFiles(): Promise<RecentFileCheck[]>
  revealInFolder(path: string): Promise<void>
  setWindowTitle(title: string): Promise<void>
  /**
   * Registers a window-close interceptor. Returning `true` allows the window to close;
   * returning `false` cancels the close.
   */
  onCloseRequested(handler: () => Promise<boolean> | boolean): Promise<() => void>
  closeWindow(): Promise<void>
  takePendingOpenFiles(): Promise<string[]>
  onOpenFile(handler: (path: string) => void): Promise<() => void>
  getToolchainStatus(): Promise<ToolchainStatus>
  ensureAvrToolchain(): Promise<ToolchainStatus>
  onToolchainProgress(handler: (progress: ToolchainProgress) => void): Promise<() => void>
  compileSketch(request: CompileSketchRequest): Promise<CompileSketchResult>
  listInstalledCores(): Promise<InstalledCoreInfo[]>
  installBoardCore(coreId: BoardCoreId): Promise<InstalledCoreInfo>
  updateBoardCore(coreId: BoardCoreId): Promise<InstalledCoreInfo>
  removeBoardCore(coreId: BoardCoreId): Promise<void>
  /** Built-in and added Arduino libraries; needs no internet. */
  listLibraries(): Promise<ArduinoLibrary[]>
  /** Searches the Arduino library list (downloaded once a day). */
  searchLibraries(query: string): Promise<ArduinoLibrary[]>
  /** Installs a library of the list, with the libraries it needs. */
  installLibrary(name: string): Promise<void>
  /** Adds a library from a repository address or the path of a ZIP file. */
  addLibrary(address: string): Promise<void>
  removeLibrary(name: string): Promise<void>
  readLibraryExample(name: string, example: string): Promise<string>
  /** Opens a web page in the system browser (sign-in, Download Skema). */
  openExternalUrl(url: string): Promise<void>
  /** OS keychain / secure store (Credential Manager, macOS Keychain, Secret Service). */
  secureStoreGet(key: string): Promise<string | null>
  secureStoreSet(key: string, value: string): Promise<void>
  secureStoreDelete(key: string): Promise<void>
  /**
   * Built-in assistant (ADR-058). The API keys live in the OS keychain and are read only by the
   * native side; the webview can save or remove one but never read it back.
   */
  aiKeyStatus(target: AiTarget): Promise<{ hasKey: boolean }>
  aiSaveKey(target: AiTarget, key: string): Promise<void>
  aiRemoveKey(target: AiTarget): Promise<void>
  /** Models the service offers. Rejects with its error if it refuses the key or cannot be reached. */
  aiListModels(target: AiTarget): Promise<AiModelInfo[]>
  /**
   * Starts a streaming request in the service's own format; events arrive through `onAiStream` by
   * `requestId`.
   */
  aiStreamMessage(requestId: string, target: AiTarget, body: Record<string, unknown>): Promise<void>
  aiCancel(requestId: string): Promise<void>
  onAiStream(handler: (message: AiStreamMessage) => void): Promise<() => void>
  /** Local MCP server (ADR-060): the app answers AI apps launched as `skema mcp`. */
  mcpAttach(): Promise<McpInfo>
  mcpRespond(conn: number, line: string): Promise<void>
  mcpDisconnect(conn: number): Promise<void>
  mcpRevealClaudeConfig(): Promise<void>
  onMcpEvent(handler: (event: McpEvent) => void): Promise<() => void>
  /** The PC name shown in version history and the conflict prompt. */
  getDeviceName(): Promise<string>
  /** skema://auth-callback and skema://open/<slug> links received before the UI subscribed. */
  takePendingDeepLinks(): Promise<string[]>
  onDeepLink(handler: (url: string) => void): Promise<() => void>
}
