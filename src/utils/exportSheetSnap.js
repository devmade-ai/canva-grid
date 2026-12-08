// Requirement: Fit short-landscape export bottom-sheet snap to measured content height.
// Approach: Visible snap vh from handle + export block + scroller padding (fit scroll mode).
// Alternatives:
//   - Minimal snap via scroller max-height alone: Rejected — forces a tall snap and wastes canvas.

import { SNAP_EXPORT_SHORT_EXPANDED, SNAP_HALF } from '../components/bottomSheetConstants.js'

/** Rounding slack when converting measured export chrome px → snap vh (fit-content snap). */
export const SNAP_FIT_SLACK_PX = 0

/** `--nav-height` fallback: MobileNav dock row (3.5rem) when the shell variable is unset. */
export const FALLBACK_SHELL_NAV_HEIGHT_REM = 3.5
/** `--safe-bottom` fallback: no extra inset when the safe-area variable is unset. */
export const FALLBACK_SHELL_SAFE_BOTTOM_REM = 0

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

export function remPx() {
  if (typeof document === 'undefined') return 16
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
}

export function shellNavHeightPx() {
  return readCssLengthPx('--nav-height', FALLBACK_SHELL_NAV_HEIGHT_REM)
}

export function shellSafeBottomPx() {
  return readCssLengthPx('--safe-bottom', FALLBACK_SHELL_SAFE_BOTTOM_REM)
}

/** BottomSheet scroller `pb-4` (1rem) — padding below export root in fit scroll mode. */
export function bottomSheetScrollerPaddingPx() {
  const scroller = document.querySelector('[data-sheet-scroller]')
  if (scroller) {
    const pb = parseFloat(getComputedStyle(scroller).paddingBottom)
    if (Number.isFinite(pb) && pb > 0) return pb
  }
  return remPx()
}

/**
 * Sheet overlay subtracted from <main> for mobile preview scale.
 * Requirement: Short-landscape collapsed — scale preview to fit above the compact sheet (measured overlap).
 * Expanded — keep collapsed overlay so the design does not rescale when the sheet grows.
 * Alternatives:
 *   - Zero overlay while export short landscape: Rejected — design sat behind a ~165px collapsed sheet.
 */
export function mobilePreviewSheetOverlayPx({
  isMobile,
  mobileSheetOpen,
  exportShortLandscape,
  exportMoreOpen,
  measuredOverlayPx,
  frozenCollapsedOverlayPx,
}) {
  if (!isMobile || !mobileSheetOpen) return 0
  if (exportShortLandscape && exportMoreOpen) {
    const frozen = frozenCollapsedOverlayPx
    if (frozen != null && frozen > 0) return frozen
    return Math.max(0, measuredOverlayPx)
  }
  if (exportShortLandscape && !exportMoreOpen) {
    return Math.max(0, measuredOverlayPx)
  }
  return Math.max(0, measuredOverlayPx)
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
  const shortLandscape =
    typeof window !== 'undefined'
    && window.innerWidth > window.innerHeight
    && window.innerHeight <= 500
  // Requirement: Collapsed short-landscape export docked above nav uses scroller pb-0.
  // While "More" is open the scroller still has pb-4 — must not count it in the latch estimate.
  const scrollerPadPx = shortLandscape && !moreOpen ? 0 : bottomSheetScrollerPaddingPx()
  if (!moreOpen) {
    const compactRow = exportRoot.querySelector('[data-export-compact-primary]')
    const primary = exportRoot.querySelector('.export-buttons-primary')
    let chromePx
    if (shortLandscape && compactRow) {
      chromePx = compactRow.offsetHeight > 0 ? compactRow.offsetHeight : 40
    } else {
      const chromeEl =
        compactRow && compactRow.offsetParent !== null
          ? compactRow
          : primary
      chromePx = chromeEl?.offsetHeight ?? exportRoot.offsetHeight
    }
    return chromePx + scrollerPadPx
  }
  const primary = exportRoot.querySelector('.export-buttons-primary')
  const toggle = exportRoot.querySelector('.export-more-toggle')
  const dockPad = shellNavHeightPx() + shellSafeBottomPx()
  if (primary && toggle) {
    const secondary = exportRoot.querySelector('[data-export-secondary]')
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
  // Requirement: Collapsed export snap hugs compact primary row — not generic SNAP_HALF (45vh).
  // Alternatives:
  //   - Math.max(SNAP_HALF, snap): Rejected — forced ~175px sheet on 390px-tall landscape.
  return Math.min(SNAP_EXPORT_SHORT_EXPANDED, Math.max(8, Math.ceil(snap * 10) / 10))
}

/**
 * Preview latch for short-landscape export while the sheet is expanded.
 * Requirement: Rotating into short landscape with "More" open must scale like the collapsed row.
 * Approach: Geometry from docked sheet above nav (handle + primary only), not the expanded sheet rect.
 * Alternatives:
 *   - Reuse last frozen gap from portrait: Rejected — ~35px preview after rotate while expanded.
 *
 * @param {HTMLElement | null} main <main> preview container
 * @param {HTMLElement | null} header mobile header
 * @returns {{ gap: number, overlap: number } | null}
 */
export function estimateShortLandscapeCollapsedPreviewMetrics(main, header) {
  if (typeof window === 'undefined' || !header) return null
  const exportRoot = document.querySelector('.export-buttons-root')
  const handle = document.querySelector('[data-sheet-handle]')
  if (!exportRoot || !handle) return null

  const scrollerNeedPx = measureExportCollapsedScrollerNeedPx(exportRoot, { moreOpen: false })
  const handlePx = handle.offsetHeight > 0 ? handle.offsetHeight : 40
  const sheetChromePx = handlePx + scrollerNeedPx
  const dockPx = shellNavHeightPx() + shellSafeBottomPx()
  const collapsedSheetTop = window.innerHeight - dockPx - sheetChromePx
  const headerBottom = header.getBoundingClientRect().bottom
  const gap = Math.max(0, collapsedSheetTop - headerBottom)
  const mainBottom = main?.getBoundingClientRect().bottom ?? collapsedSheetTop + gap
  const overlap = Math.max(0, mainBottom - collapsedSheetTop)
  return { gap, overlap }
}