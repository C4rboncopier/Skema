import type { ViewportTool } from '@/types/layout'

const CAMERA = 'Middle-drag to orbit, right-drag to pan, scroll to zoom'

/** What the mouse does with each tool, shown until the camera is moved for the first time. */
export const TOOL_HINTS: Readonly<Record<ViewportTool, string>> = {
  hand: 'Drag to pan, middle-drag to orbit, scroll to zoom',
  select: `Drag a part to move it, R turns it while you hold it. ${CAMERA}`,
  move: `Drag a handle or the part. ${CAMERA}`,
  rotate: `Drag a ring to turn the part. ${CAMERA}`,
  wire: `Click one pin, then another. ${CAMERA}`,
}

export function hintForTool(tool: ViewportTool): string {
  return TOOL_HINTS[tool]
}
