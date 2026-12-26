import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { loadNextWire, saveNextWire, type NextWire } from '@/services/jumpers'
import type { PinRef, Transform, WaterEnd } from '@skema/project-format'
import {
  combineSelection,
  rotateYawStep,
  type SelectMode,
  type Vec3,
  type ViewportMountHit,
} from '@skema/scene'
import { clampLayout, loadLayoutPreferences, saveLayoutPreferences } from '@/services/layoutStorage'
import type { SelectionSnapshot } from '@/services/selectionActions'
import type { PickedModelFile } from '@/services/modelImportService'
import type {
  CameraPresetId,
  CameraRequest,
  DraftWireState,
  EditorProblem,
  HoveredPinTarget,
  HoveredWirePin,
  LiveTransformState,
  PlacingLandingPose,
  PartsTab,
  PartTab,
  PlacingState,
  QuickPlaceRequest,
  SettingsSection,
  SidePanel,
  StripTab,
  ViewMode,
  ViewportTool,
} from '@/types/layout'

/** What the right half of the Split view shows. */
export type SplitRightPane = 'breadboard' | 'dashboard'

export const useEditorStore = defineStore('editor', () => {
  const initial = loadLayoutPreferences()

  const sideWidth = ref(initial.sideWidth)
  const sideCollapsed = ref(initial.sideCollapsed)
  const sidePanel = ref<SidePanel>('selection')
  const partTab = ref<PartTab>('code')
  const stripHeight = ref(initial.stripHeight)
  const stripCollapsed = ref(initial.stripCollapsed)
  const stripTab = ref<StripTab>(initial.stripTab)
  /** The parts drawer floating on the scene. */
  const partsOpen = ref(false)
  const partsTab = ref<PartsTab>('library')

  /** Every selected part, in pick order (Viewport Tools v1, ADR-063). */
  const selectedPartIds = ref<string[]>([])
  /** The "active" part: last one picked; the Inspector and `selectedPartId` follow it. */
  const activePartId = ref<string | null>(null)
  /** The active part, so code written for a single selection keeps working. */
  const selectedPartId = computed(() => activePartId.value)
  /** Ctrl+C copy of parts and the wires between them (in-app, not the OS clipboard). */
  const partClipboard = shallowRef<SelectionSnapshot | null>(null)
  const partClipboardPastes = ref(0)
  const selectedWireId = ref<string | null>(null)
  /** Bend handle picked on the selected wire, so Delete removes the bend (Wire Hop-overs v1). */
  const selectedWireBendIndex = ref<number | null>(null)
  const selectedModelId = ref<string | null>(null)
  const selectedZoneId = ref<string | null>(null)
  const selectedPersonId = ref<string | null>(null)
  const drawingPathPersonId = ref<string | null>(null)
  /** Tank, plant pot or tap picked in 3D or in the World panel (Water Simulation v1). */
  const selectedWaterItemId = ref<string | null>(null)
  const selectedHoseId = ref<string | null>(null)
  /** Fire, smoke source or burnable box picked in 3D or in the World panel (Fire and Smoke v1). */
  const selectedFireItemId = ref<string | null>(null)
  /** "Draw hose" is on; `from` is the end already picked. */
  const drawingHose = shallowRef<{ from: WaterEnd | null } | null>(null)
  const pendingModelImport = shallowRef<PickedModelFile | null>(null)
  /** Set when the file being imported becomes a moving object: a new one, or the look of `id`. */
  const movingImport = shallowRef<{ id: string | null } | null>(null)
  const modelSetupId = ref<string | null>(null)
  const highlightedNetId = ref<string | null>(null)
  const draftWire = shallowRef<DraftWireState | null>(null)
  /** What the next wire will be; stays until another one is picked. */
  const nextWire = shallowRef<NextWire>(loadNextWire())
  const hoveredWirePin = shallowRef<HoveredWirePin | null>(null)
  const codeRevealRequest = shallowRef<{
    partInstanceId?: string
    line: number
    column: number
    seq: number
  } | null>(null)
  let codeRevealSeq = 0
  const hiddenPartIds = ref<Set<string>>(new Set())
  const fullscreen = ref(false)
  const activeTool = ref<ViewportTool>('select')
  const viewMode = ref<ViewMode>('3d')
  /** What the right half of Split shows (Network and Dashboard v1 D). */
  const splitRight = ref<SplitRightPane>('breadboard')
  /** Selected dashboard widget (its settings show in the dashboard's right pane). */
  const selectedDashboardWidgetId = ref<string | null>(null)
  const settingsOpen = ref(false)
  const assistantOpen = computed(() => sidePanel.value === 'assistant' && !sideCollapsed.value)
  /** Which Settings tab is shown: Compilers (Phase 2) or Graphics (step 3.10). */
  const settingsSection = ref<SettingsSection>('compilers')
  const cameraHintDismissed = ref(initial.hintsSeen)
  /** Breadboard view: its own neat arrangement, or the places in 3D. */
  const breadboardArranged = ref(initial.breadboardArranged)
  /** Text bubbles over pins during a run. */
  const bubbles = ref(initial.bubbles)
  const fps = ref(60)
  const diagnosticsOpen = ref(false)

  const placing = shallowRef<PlacingState | null>(null)
  const placingLandingPose = shallowRef<PlacingLandingPose | null>(null)
  /** What the placing ghost is over: a header it fits or a host it does not (Phase 9 UI v1 B). */
  const placingMount = shallowRef<ViewportMountHit | null>(null)
  const quickPlaceRequest = shallowRef<QuickPlaceRequest | null>(null)
  const liveTransform = shallowRef<LiveTransformState | null>(null)
  const hoveredPin = shallowRef<HoveredPinTarget | null>(null)
  const problems = ref<EditorProblem[]>([])

  const partsSearchFocusTick = ref(0)
  const cameraRequest = shallowRef<CameraRequest | null>(null)
  let cameraRequestSeq = 0
  let quickPlaceSeq = 0

  function persistLayout() {
    const prefs = clampLayout({
      sideWidth: sideWidth.value,
      sideCollapsed: sideCollapsed.value,
      stripHeight: stripHeight.value,
      stripCollapsed: stripCollapsed.value,
      stripTab: stripTab.value,
      hintsSeen: cameraHintDismissed.value,
      breadboardArranged: breadboardArranged.value,
      bubbles: bubbles.value,
    })
    sideWidth.value = prefs.sideWidth
    stripHeight.value = prefs.stripHeight
    saveLayoutPreferences(prefs)
  }

  function setBreadboardArranged(on: boolean) {
    breadboardArranged.value = on
    persistLayout()
  }

  function toggleBubbles() {
    bubbles.value = !bubbles.value
    persistLayout()
  }

  /** Shows a panel on the right, unfolding it when needed. */
  function openSide(panel: SidePanel) {
    sidePanel.value = panel
    sideCollapsed.value = false
    persistLayout()
  }

  /** The Room and Ask AI buttons: open the panel, or go back to the selection. */
  function toggleSide(panel: SidePanel) {
    openSide(sidePanel.value === panel && !sideCollapsed.value ? 'selection' : panel)
  }

  /** Opens the Room panel with a moving object selected. */
  function openMovingObject(id: string) {
    openSide('room')
    selectPerson(id)
  }

  function setSideCollapsed(collapsed: boolean) {
    sideCollapsed.value = collapsed
    persistLayout()
  }

  function setSideWidth(width: number) {
    sideWidth.value = width
    persistLayout()
  }

  /** Shows a tab of the selected part (code, serial, ...). */
  function openPartTab(tab: PartTab) {
    partTab.value = tab
    openSide('selection')
  }

  function openStrip(tab: StripTab) {
    stripTab.value = tab
    stripCollapsed.value = false
    persistLayout()
  }

  function setStripCollapsed(collapsed: boolean) {
    stripCollapsed.value = collapsed
    persistLayout()
  }

  function setStripHeight(height: number) {
    stripHeight.value = height
    persistLayout()
  }

  function openParts(tab: PartsTab = 'library') {
    partsTab.value = tab
    partsOpen.value = true
  }

  function closeParts() {
    partsOpen.value = false
  }

  /** Picking something in the scene brings its panel forward, unless the assistant is open. */
  function showSelection() {
    if (sidePanel.value !== 'assistant') sidePanel.value = 'selection'
  }

  function applyPartSelection(ids: string[], active: string | null) {
    selectedPartIds.value = ids
    activePartId.value = active
    if (ids.length > 0) {
      showSelection()
      selectedWireId.value = null
      selectedModelId.value = null
      highlightedNetId.value = null
      clearWorldItemSelection()
    }
    if (liveTransform.value && !ids.includes(liveTransform.value.partId)) {
      liveTransform.value = null
    }
    if (hoveredPin.value && hoveredPin.value.partInstanceId !== active) {
      hoveredPin.value = null
    }
  }

  /** Select only this part (or clear with `null`). */
  function selectPart(id: string | null) {
    applyPartSelection(id === null ? [] : [id], id)
  }

  /** Replace the selection with `ids`; the active part is `active` or the last id. */
  function setPartSelection(ids: readonly string[], active?: string | null) {
    const unique = [...new Set(ids)]
    const nextActive =
      active !== undefined && active !== null && unique.includes(active)
        ? active
        : (unique[unique.length - 1] ?? null)
    applyPartSelection(unique, nextActive)
  }

  /** Combine `ids` with the selection (add / remove / toggle / replace). */
  function updatePartSelection(ids: readonly string[], mode: SelectMode) {
    const next = combineSelection(selectedPartIds.value, ids, mode)
    let active = activePartId.value
    if (mode === 'add' || mode === 'toggle') {
      const lastNew = [...ids]
        .reverse()
        .find((id) => next.includes(id) && !selectedPartIds.value.includes(id))
      if (lastNew) active = lastNew
    }
    if (active === null || !next.includes(active)) active = next[next.length - 1] ?? null
    applyPartSelection(next, active)
  }

  function addPartToSelection(id: string) {
    updatePartSelection([id], 'add')
  }

  function removePartFromSelection(id: string) {
    updatePartSelection([id], 'remove')
  }

  function togglePartSelection(id: string) {
    updatePartSelection([id], 'toggle')
  }

  /** Select every id in `ids` (Ctrl+A); the active part stays if it is among them. */
  function selectAllParts(ids: readonly string[]) {
    setPartSelection(ids, activePartId.value)
  }

  function setPartClipboard(snapshot: SelectionSnapshot | null) {
    partClipboard.value = snapshot
    partClipboardPastes.value = 0
  }

  function notePartClipboardPasted() {
    partClipboardPastes.value++
  }

  function clearPartSelection() {
    applyPartSelection([], null)
  }

  function isPartSelected(id: string): boolean {
    return selectedPartIds.value.includes(id)
  }

  function selectWire(id: string | null) {
    if (id !== selectedWireId.value) selectedWireBendIndex.value = null
    selectedWireId.value = id
    if (id !== null) {
      showSelection()
      clearPartSelection()
      selectedModelId.value = null
      highlightedNetId.value = null
      clearWorldItemSelection()
    }
  }

  function selectWireBend(index: number | null) {
    selectedWireBendIndex.value = selectedWireId.value === null ? null : index
  }

  function selectModel(id: string | null) {
    selectedModelId.value = id
    if (id !== null) {
      showSelection()
      clearPartSelection()
      selectedWireId.value = null
      highlightedNetId.value = null
      clearWorldItemSelection()
    }
  }

  function openModelImport(file: PickedModelFile, moving: { id: string | null } | null = null) {
    movingImport.value = moving
    pendingModelImport.value = file
  }

  function closeModelImport() {
    pendingModelImport.value = null
    movingImport.value = null
  }

  function openModelSetup(modelId: string) {
    modelSetupId.value = modelId
  }

  function closeModelSetup() {
    modelSetupId.value = null
  }

  function selectZone(id: string | null) {
    selectedZoneId.value = id
  }

  function selectPerson(id: string | null) {
    selectedPersonId.value = id
    if (drawingPathPersonId.value && drawingPathPersonId.value !== id) {
      drawingPathPersonId.value = null
    }
  }

  function startDrawingPersonPath(personId: string) {
    drawingHose.value = null
    selectedPersonId.value = personId
    drawingPathPersonId.value = personId
    draftWire.value = null
    placing.value = null
  }

  function stopDrawingPersonPath() {
    drawingPathPersonId.value = null
  }

  function clearWorldItemSelection() {
    selectedWaterItemId.value = null
    selectedHoseId.value = null
    selectedFireItemId.value = null
  }

  /** Delete acts on one thing, so picking water drops every other selection. */
  function selectWater(itemId: string | null, hoseId: string | null) {
    if (itemId !== null || hoseId !== null) {
      clearPartSelection()
      selectedWireId.value = null
      selectedModelId.value = null
      highlightedNetId.value = null
    }
    selectedWaterItemId.value = itemId
    selectedHoseId.value = hoseId
    selectedFireItemId.value = null
  }

  function selectFireItem(id: string | null) {
    if (id !== null) {
      clearPartSelection()
      selectedWireId.value = null
      selectedModelId.value = null
      highlightedNetId.value = null
    }
    clearWorldItemSelection()
    selectedFireItemId.value = id
  }

  function selectWaterItem(id: string | null) {
    selectWater(id, null)
  }

  function selectHose(id: string | null) {
    selectWater(null, id)
  }

  /** `from` is null when the user still has to click where the hose starts. */
  function startDrawingHose(from: WaterEnd | null) {
    stopDrawingPersonPath()
    draftWire.value = null
    placing.value = null
    activeTool.value = 'select'
    drawingHose.value = { from }
  }

  function stopDrawingHose() {
    drawingHose.value = null
  }

  function toggleHighlightNet(netId: string | null) {
    if (netId === null || highlightedNetId.value === netId) {
      highlightedNetId.value = null
    } else {
      highlightedNetId.value = netId
    }
  }

  function startDraftWire(from: PinRef, color: string) {
    draftWire.value = { from, bends3d: [], color }
  }

  function setNextWire(next: Partial<NextWire>) {
    nextWire.value = { ...nextWire.value, ...next }
    saveNextWire(nextWire.value)
  }

  function addDraftWireBend(point: Vec3) {
    if (!draftWire.value) return
    draftWire.value = {
      ...draftWire.value,
      bends3d: [...draftWire.value.bends3d, point],
    }
  }

  function popDraftWireBend(): boolean {
    if (!draftWire.value || draftWire.value.bends3d.length === 0) return false
    draftWire.value = {
      ...draftWire.value,
      bends3d: draftWire.value.bends3d.slice(0, -1),
    }
    return true
  }

  function cancelDraftWire() {
    draftWire.value = null
  }

  function setHoveredWirePin(pick: HoveredWirePin | null) {
    hoveredWirePin.value = pick
  }

  function requestCodeReveal(line: number, column = 1, partInstanceId?: string) {
    if (partInstanceId) selectPart(partInstanceId)
    openPartTab('code')
    codeRevealRequest.value = { partInstanceId, line, column, seq: ++codeRevealSeq }
  }

  function setCompilerProblems(
    boardPartInstanceId: string,
    compilerProblems: readonly Omit<EditorProblem, 'source'>[],
  ) {
    const kept = problems.value.filter(
      (p) => !(p.source === 'compiler' && p.partInstanceId === boardPartInstanceId),
    )
    problems.value = [
      ...kept,
      ...compilerProblems.map((p) => ({
        ...p,
        partInstanceId: boardPartInstanceId,
        source: 'compiler' as const,
      })),
    ]
  }

  function setWiringProblems(wiringProblems: readonly Omit<EditorProblem, 'source'>[]) {
    const kept = problems.value.filter((p) => p.source !== 'wiring')
    problems.value = [
      ...kept,
      ...wiringProblems.map((p) => ({
        ...p,
        source: 'wiring' as const,
      })),
    ]
  }

  function setErcProblems(ercProblems: readonly EditorProblem[]) {
    const kept = problems.value.filter((p) => p.source !== 'erc')
    problems.value = [
      ...kept,
      ...ercProblems.map((p) => ({
        ...p,
        source: 'erc' as const,
      })),
    ]
  }

  function setHoveredPin(partInstanceId: string, pinId: string) {
    hoveredPin.value = { partInstanceId, pinId }
  }

  function clearHoveredPin() {
    hoveredPin.value = null
  }

  function setActiveTool(tool: ViewportTool) {
    if (activeTool.value === 'wire' && tool !== 'wire') {
      draftWire.value = null
      hoveredWirePin.value = null
    }
    if (tool !== 'select') drawingHose.value = null
    activeTool.value = tool
  }

  function setViewMode(mode: ViewMode) {
    viewMode.value = mode
  }

  function setSplitRight(pane: SplitRightPane) {
    splitRight.value = pane
  }

  function selectDashboardWidget(id: string | null) {
    selectedDashboardWidgetId.value = id
    // A selected part/wire would otherwise also react to Delete.
    if (id !== null) {
      clearPartSelection()
      selectedWireId.value = null
      selectedModelId.value = null
    }
  }

  /** Open or close Settings; pass a section to jump to it (the fps readout opens Graphics). */
  function setSettingsOpen(open: boolean, section?: SettingsSection) {
    if (section) settingsSection.value = section
    settingsOpen.value = open
  }

  function toggleAssistant(open: boolean = !assistantOpen.value) {
    if (open) openSide('assistant')
    else if (sidePanel.value === 'assistant') sidePanel.value = 'selection'
  }

  function setSettingsSection(section: SettingsSection) {
    settingsSection.value = section
  }

  function togglePartVisibility(id: string) {
    const next = new Set(hiddenPartIds.value)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    hiddenPartIds.value = next
  }

  function isPartHidden(id: string): boolean {
    return hiddenPartIds.value.has(id)
  }

  function toggleFullscreen() {
    fullscreen.value = !fullscreen.value
  }

  function exitFullscreen() {
    fullscreen.value = false
  }

  function dismissCameraHint() {
    if (cameraHintDismissed.value) return
    cameraHintDismissed.value = true
    persistLayout()
  }

  function setFps(nextFps: number) {
    if (Number.isFinite(nextFps) && nextFps >= 0) {
      fps.value = Math.round(nextFps)
    }
  }

  function requestPartsSearchFocus() {
    fullscreen.value = false
    openParts()
    partsSearchFocusTick.value++
  }

  function requestCameraPreset(preset: CameraPresetId) {
    cameraRequest.value = { kind: 'preset', preset, seq: ++cameraRequestSeq }
  }

  function requestCameraFocus(target: [number, number, number], distanceM?: number) {
    cameraRequest.value = { kind: 'focus', target, distanceM, seq: ++cameraRequestSeq }
  }

  function requestCameraHome() {
    cameraRequest.value = { kind: 'home', seq: ++cameraRequestSeq }
  }

  function setDiagnosticsOpen(open: boolean) {
    diagnosticsOpen.value = open
  }

  function startPlacing(partId: string, clientX: number, clientY: number, freeSnap = false) {
    drawingHose.value = null
    placingLandingPose.value = null
    placingMount.value = null
    placing.value = {
      partId,
      rotationY: 0,
      clientX,
      clientY,
      freeSnap,
    }
  }

  function updatePlacingPointer(clientX: number, clientY: number, freeSnap: boolean) {
    if (!placing.value) return
    placing.value = {
      ...placing.value,
      clientX,
      clientY,
      freeSnap,
    }
  }

  function setPlacingFreeSnap(freeSnap: boolean) {
    if (!placing.value || placing.value.freeSnap === freeSnap) return
    placing.value = {
      ...placing.value,
      freeSnap,
    }
  }

  function rotatePlacing90() {
    if (!placing.value) return
    placing.value = {
      ...placing.value,
      rotationY: rotateYawStep(placing.value.rotationY),
    }
  }

  function setPlacingLandingPose(pose: PlacingLandingPose | null) {
    const cur = placingLandingPose.value
    if (cur === null && pose === null) return
    if (
      cur &&
      pose &&
      cur.yawRad === pose.yawRad &&
      cur.rotation?.join() === pose.rotation?.join() &&
      cur.position[0] === pose.position[0] &&
      cur.position[1] === pose.position[1] &&
      cur.position[2] === pose.position[2]
    ) {
      return
    }
    placingLandingPose.value = pose
  }

  function setPlacingMount(hit: ViewportMountHit | null) {
    const cur = placingMount.value
    if (cur?.hostId === hit?.hostId && cur?.state === hit?.state) return
    placingMount.value = hit
  }

  function cancelPlacing() {
    placing.value = null
    placingLandingPose.value = null
    placingMount.value = null
  }

  function requestQuickPlace(partId: string) {
    quickPlaceRequest.value = { partId, seq: ++quickPlaceSeq }
  }

  function setLiveTransform(partId: string, transform: Transform) {
    liveTransform.value = { partId, transform }
  }

  function clearLiveTransform() {
    liveTransform.value = null
  }

  function reportModelError(partInstanceId: string, message: string) {
    const id = `model-error:${partInstanceId}`
    if (problems.value.some((p) => p.id === id)) return
    problems.value = [
      ...problems.value,
      {
        id,
        partInstanceId,
        severity: 'error',
        message,
      },
    ]
  }

  function clearPartProblems(partInstanceId: string) {
    if (!problems.value.some((p) => p.partInstanceId === partInstanceId)) return
    problems.value = problems.value.filter((p) => p.partInstanceId !== partInstanceId)
  }

  function pruneProblemsForParts(activePartIds: ReadonlySet<string>) {
    const next = problems.value.filter(
      (p) => !p.partInstanceId || activePartIds.has(p.partInstanceId),
    )
    if (next.length !== problems.value.length) {
      problems.value = next
    }
  }

  return {
    sideWidth,
    sideCollapsed,
    sidePanel,
    partTab,
    stripHeight,
    stripCollapsed,
    stripTab,
    partsOpen,
    partsTab,
    openSide,
    toggleSide,
    setSideCollapsed,
    setSideWidth,
    openPartTab,
    openStrip,
    setStripCollapsed,
    setStripHeight,
    openParts,
    closeParts,
    selectedPartId,
    selectedPartIds,
    activePartId,
    partClipboard,
    partClipboardPastes,
    setPartClipboard,
    notePartClipboardPasted,
    selectedWireId,
    selectedWireBendIndex,
    selectedModelId,
    selectedZoneId,
    selectedPersonId,
    drawingPathPersonId,
    selectedWaterItemId,
    selectedFireItemId,
    selectedHoseId,
    drawingHose,
    pendingModelImport,
    movingImport,
    modelSetupId,
    highlightedNetId,
    draftWire,
    nextWire,
    setNextWire,
    hoveredWirePin,
    codeRevealRequest,
    hiddenPartIds,
    fullscreen,
    activeTool,
    viewMode,
    splitRight,
    selectedDashboardWidgetId,
    settingsOpen,
    settingsSection,
    assistantOpen,
    toggleAssistant,
    cameraHintDismissed,
    breadboardArranged,
    bubbles,
    toggleBubbles,
    setBreadboardArranged,
    fps,
    diagnosticsOpen,
    placing,
    placingLandingPose,
    placingMount,
    quickPlaceRequest,
    liveTransform,
    hoveredPin,
    problems,
    partsSearchFocusTick,
    cameraRequest,
    openMovingObject,
    selectPart,
    setPartSelection,
    updatePartSelection,
    addPartToSelection,
    removePartFromSelection,
    togglePartSelection,
    selectAllParts,
    clearPartSelection,
    isPartSelected,
    selectWire,
    selectWireBend,
    selectModel,
    openModelImport,
    closeModelImport,
    openModelSetup,
    closeModelSetup,
    selectZone,
    selectPerson,
    startDrawingPersonPath,
    stopDrawingPersonPath,
    selectWaterItem,
    selectFireItem,
    selectHose,
    startDrawingHose,
    stopDrawingHose,
    toggleHighlightNet,
    startDraftWire,
    addDraftWireBend,
    popDraftWireBend,
    cancelDraftWire,
    setHoveredWirePin,
    requestCodeReveal,
    setCompilerProblems,
    setWiringProblems,
    setErcProblems,
    setActiveTool,
    setViewMode,
    setSplitRight,
    selectDashboardWidget,
    setSettingsOpen,
    togglePartVisibility,
    isPartHidden,
    toggleFullscreen,
    exitFullscreen,
    dismissCameraHint,
    setFps,
    requestPartsSearchFocus,
    requestCameraPreset,
    requestCameraFocus,
    requestCameraHome,
    setDiagnosticsOpen,
    setSettingsSection,
    startPlacing,
    updatePlacingPointer,
    setPlacingFreeSnap,
    rotatePlacing90,
    setPlacingLandingPose,
    setPlacingMount,
    cancelPlacing,
    requestQuickPlace,
    setLiveTransform,
    clearLiveTransform,
    setHoveredPin,
    clearHoveredPin,
    reportModelError,
    clearPartProblems,
    pruneProblemsForParts,
  }
})
