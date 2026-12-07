// Requirement: Fit short-landscape export bottom-sheet snap to measured content height.
// Approach: Visible snap vh from handle + export block + scroller padding (fit scroll mode).
// Alternatives:
//   - Minimal snap via scroller max-height alone: Rejected — forces a tall snap and wastes canvas.

import { SNAP_EXPORT_SHORT_EXPANDED, SNAP_HALF } from '../components/BottomSheet'

const SNAP_FIT_SLACK_PX = 14

/**
 * @param {number} exportScrollerNeedPx export root height + BottomSheet scroller pb-4
 * @param {number} handlePx measured drag-handle row height
 */
export function snapVhForExportContentPx(exportScrollerNeedPx, handlePx) {
  if (typeof window === 'undefined' || exportScrollerNeedPx <= 0) return SNAP_HALF
  const H = window.innerHeight
  const snap = ((handlePx + exportScrollerNeedPx + SNAP_FIT_SLACK_PX) / H) * 100
  return Math.min(
    SNAP_EXPORT_SHORT_EXPANDED,
    Math.max(SNAP_HALF, Math.ceil(snap * 10) / 10),
  )
}