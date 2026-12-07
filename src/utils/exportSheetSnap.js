// Requirement: Fit short-landscape export bottom-sheet snap to measured content height.
// Approach: Visible snap vh from handle + export block + scroller padding (fit scroll mode).
// Alternatives:
//   - Minimal snap via scroller max-height alone: Rejected — forces a tall snap and wastes canvas.

import { SNAP_EXPORT_SHORT_EXPANDED, SNAP_HALF } from '../components/BottomSheet'

const SNAP_FIT_SLACK_PX = 14
// Keep in sync with BottomSheet SHEET_CAP_REM (sheet maxHeight cap on short viewports).
const SHEET_CAP_REM = 6
const SNAP_FULL = SNAP_EXPORT_SHORT_EXPANDED

function readAppHeightPx() {
  if (typeof window === 'undefined') return 0
  const H = window.innerHeight
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim()
  if (raw.endsWith('px')) {
    const px = parseFloat(raw)
    if (Number.isFinite(px) && px > 0) return px
  }
  if (raw.endsWith('rem')) {
    const px = parseFloat(raw) * remPx()
    if (Number.isFinite(px) && px > 0) return px
  }
  return H
}

function remPx() {
  if (typeof document === 'undefined') return 16
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
}

/** Read a CSS custom property as pixels (handles bare px and rem values). */
function readCssLengthPx(name, fallbackRem) {
  if (typeof document === 'undefined') return fallbackRem * 16
  const rem = remPx()
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const n = parseFloat(raw)
  if (!Number.isFinite(n)) return fallbackRem * rem
  if (raw.endsWith('rem')) return n * rem
  return n
}

/**
 * Sheet top (viewport px) for a snap value — mirrors BottomSheet translateY + height cap.
 * @param {number} snapVh visible snap in vh (same units as sheetSnap state)
 */
export function sheetTopPxForExportSnap(snapVh) {
  if (typeof window === 'undefined' || !snapVh) return 0
  const H = window.innerHeight
  const appHeight = readAppHeightPx()
  const sheetHeightPx = Math.min((SNAP_FULL / 100) * H, appHeight - SHEET_CAP_REM * remPx())
  const translatePx = ((SNAP_FULL - snapVh) / 100) * H
  return H - sheetHeightPx + translatePx
}

function estimateMainBottomPx() {
  if (typeof window === 'undefined') return 0
  const dock = readCssLengthPx('--nav-height', 3.5) + readCssLengthPx('--safe-bottom', 0)
  return window.innerHeight - dock
}

/** Pixels of <main> covered when the sheet is at snapVh (matches measured overlay). */
export function mainOverlayPxForExportSnap(snapVh, mainBottomPx) {
  if (!snapVh) return 0
  const bottom = mainBottomPx > 0 ? mainBottomPx : estimateMainBottomPx()
  return Math.max(0, bottom - sheetTopPxForExportSnap(snapVh))
}

/**
 * Collapsed export scroller need (handle is separate) for short-landscape snap math.
 * @param {HTMLElement} exportRoot .export-buttons-root
 * @param {{ moreOpen?: boolean }} options
 */
export function measureExportCollapsedScrollerNeedPx(exportRoot, { moreOpen = false } = {}) {
  if (!exportRoot) return 0
  const rem = remPx()
  if (!moreOpen) {
    return exportRoot.offsetHeight + rem
  }
  const primary = exportRoot.querySelector('.export-buttons-primary')
  const toggle = exportRoot.querySelector('.export-more-toggle')
  const dockPad = readCssLengthPx('--nav-height', 3.5) + readCssLengthPx('--safe-bottom', 0)
  if (primary && toggle) {
    const secondary = toggle.closest('.export-buttons-secondary')
    let secondaryChromePx = 0
    if (secondary) {
      const st = getComputedStyle(secondary)
      secondaryChromePx += parseFloat(st.paddingTop) || 0
      secondaryChromePx += parseFloat(st.borderTopWidth) || 0
    }
    return primary.offsetHeight + toggle.offsetHeight + 0.5 * rem + rem + dockPad + secondaryChromePx
  }
  return exportRoot.offsetHeight + rem
}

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