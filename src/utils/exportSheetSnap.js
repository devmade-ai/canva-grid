// Requirement: Fit short-landscape export bottom-sheet snap to measured content height.
// Approach: Visible snap vh from handle + export block + scroller padding (fit scroll mode).
// Alternatives:
//   - Minimal snap via scroller max-height alone: Rejected — forces a tall snap and wastes canvas.

import {
  SHEET_CAP_REM,
  SNAP_EXPORT_SHORT_EXPANDED,
  SNAP_HALF,
  SNAP_FULL,
} from '../components/bottomSheetConstants.js'

/** Rounding slack when converting measured export chrome px → snap vh (fit-content snap). */
export const SNAP_FIT_SLACK_PX = 14

/**
 * Read a length from a CSS custom property on `:root`.
 * Supported: unitless (px), `px`, `rem`.
 * Unsupported (`vh`, `%`, `calc()`, …): returns `fallbackRem * root font-size`.
 *
 * @param {string} name Custom property name (e.g. `--nav-height`)
 * @param {number} fallbackRem Used when the variable is missing or unsupported
 */
export function readCssLengthPx(name, fallbackRem) {
  if (typeof document === 'undefined') return fallbackRem * 16
  const rem = remPx()
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!raw) return fallbackRem * rem
  if (raw.includes('calc(') || /vh|%$/i.test(raw)) return fallbackRem * rem
  const n = parseFloat(raw)
  if (!Number.isFinite(n)) return fallbackRem * rem
  if (raw.endsWith('rem')) return n * rem
  if (raw.endsWith('px')) return n
  return n
}

function readAppHeightPx() {
  if (typeof window === 'undefined') return 0
  const H = window.innerHeight
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim()
  if (raw.includes('calc(') || /vh|%$/i.test(raw)) return H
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

export function remPx() {
  if (typeof document === 'undefined') return 16
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
}

/** BottomSheet scroller `pb-4` (1rem) — padding below export root in fit scroll mode. */
export function bottomSheetScrollerPaddingPx() {
  const scroller = document.querySelector('[aria-label="Tab controls"] > div')
  if (scroller) {
    const pb = parseFloat(getComputedStyle(scroller).paddingBottom)
    if (Number.isFinite(pb) && pb > 0) return pb
  }
  return remPx()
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

function flexColumnGapPx(flexRoot) {
  const rowGap = parseFloat(getComputedStyle(flexRoot).rowGap)
  return Number.isFinite(rowGap) ? rowGap : 0
}

/**
 * Collapsed export scroller need (handle is separate) for short-landscape snap math.
 * @param {HTMLElement} exportRoot .export-buttons-root
 * @param {{ moreOpen?: boolean }} options
 */
export function measureExportCollapsedScrollerNeedPx(exportRoot, { moreOpen = false } = {}) {
  if (!exportRoot || typeof document === 'undefined') return 0
  const scrollerPadPx = bottomSheetScrollerPaddingPx()
  if (!moreOpen) {
    return exportRoot.offsetHeight + scrollerPadPx
  }
  const primary = exportRoot.querySelector('.export-buttons-primary')
  const toggle = exportRoot.querySelector('.export-more-toggle')
  const dockPad =
    readCssLengthPx('--nav-height', 3.5) + readCssLengthPx('--safe-bottom', 0)
  if (primary && toggle) {
    const secondary = toggle.closest('.export-buttons-secondary')
    let secondaryChromePx = 0
    if (secondary) {
      const st = getComputedStyle(secondary)
      secondaryChromePx += parseFloat(st.paddingTop) || 0
      secondaryChromePx += parseFloat(st.borderTopWidth) || 0
    }
    const rowGapPx = flexColumnGapPx(exportRoot)
    return (
      primary.offsetHeight
      + rowGapPx
      + secondaryChromePx
      + toggle.offsetHeight
      + scrollerPadPx
      + dockPad
    )
  }
  return exportRoot.offsetHeight + scrollerPadPx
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