/** @jest-environment jsdom */
import { describe, expect, test, beforeEach, afterEach } from '@jest/globals'
import {
  readCssLengthPx,
  remPx,
  measureExportCollapsedScrollerNeedPx,
  estimateShortLandscapeCollapsedPreviewMetrics,
  snapVhForExportContentPx,
  SNAP_FIT_SLACK_PX,
  FALLBACK_SHELL_NAV_HEIGHT_REM,
  FALLBACK_SHELL_SAFE_BOTTOM_REM,
  shellNavHeightPx,
  shellSafeBottomPx,
  mobilePreviewSheetOverlayPx,
} from '../exportSheetSnap.js'

function setRootStyle(vars = {}, fontSizePx = 16) {
  const el = document.documentElement
  el.style.fontSize = `${fontSizePx}px`
  for (const [key, value] of Object.entries(vars)) {
    if (value === '' || value == null) el.style.removeProperty(key)
    else el.style.setProperty(key, value)
  }
}

describe('exportSheetSnap', () => {
  beforeEach(() => {
    setRootStyle()
  })

  afterEach(() => {
    setRootStyle({})
  })

  describe('readCssLengthPx', () => {
    test('parses rem and px custom properties', () => {
      setRootStyle({ '--nav-height': '3.5rem' })
      expect(readCssLengthPx('--nav-height', 3)).toBe(56)
    })
  })

  describe('mobilePreviewSheetOverlayPx', () => {
    test('collapsed short-landscape export uses measured overlay', () => {
      expect(
        mobilePreviewSheetOverlayPx({
          isMobile: true,
          mobileSheetOpen: true,
          exportShortLandscape: true,
          exportMoreOpen: false,
          measuredOverlayPx: 72,
          frozenCollapsedOverlayPx: 0,
        }),
      ).toBe(72)
    })

    test('expanded short-landscape export uses frozen collapsed overlay', () => {
      expect(
        mobilePreviewSheetOverlayPx({
          isMobile: true,
          mobileSheetOpen: true,
          exportShortLandscape: true,
          exportMoreOpen: true,
          measuredOverlayPx: 200,
          frozenCollapsedOverlayPx: 72,
        }),
      ).toBe(72)
    })

    test('uses measured overlay when not short-landscape export', () => {
      expect(
        mobilePreviewSheetOverlayPx({
          isMobile: true,
          mobileSheetOpen: true,
          exportShortLandscape: false,
          exportMoreOpen: false,
          measuredOverlayPx: 220,
        }),
      ).toBe(220)
    })
  })

  describe('measureExportCollapsedScrollerNeedPx estimate path', () => {
    test('moreOpen estimate sums primary, toggle, gap, and dock pad', () => {
      const root = document.createElement('div')
      root.className = 'export-buttons-root flex flex-col gap-2'
      Object.defineProperty(root, 'offsetHeight', { value: 200 })

      const primary = document.createElement('div')
      primary.className = 'export-buttons-primary'
      Object.defineProperty(primary, 'offsetHeight', { value: 44 })
      root.appendChild(primary)

      const toggle = document.createElement('button')
      toggle.className = 'export-more-toggle'
      Object.defineProperty(toggle, 'offsetHeight', { value: 40 })
      root.appendChild(toggle)

      document.body.appendChild(root)
      const need = measureExportCollapsedScrollerNeedPx(root, { moreOpen: true })
      document.body.removeChild(root)
      expect(need).toBeGreaterThan(44)
    })

    test('collapsed measures primary only', () => {
      const root = document.createElement('div')
      root.className = 'export-buttons-root'
      const primary = document.createElement('div')
      primary.className = 'export-buttons-primary'
      Object.defineProperty(primary, 'offsetHeight', { value: 48 })
      root.appendChild(primary)
      const secondary = document.createElement('div')
      secondary.className = 'export-buttons-secondary'
      Object.defineProperty(secondary, 'offsetHeight', { value: 80 })
      root.appendChild(secondary)
      Object.defineProperty(root, 'offsetHeight', { value: 128 })

      document.body.appendChild(root)
      const need = measureExportCollapsedScrollerNeedPx(root, { moreOpen: false })
      document.body.removeChild(root)
      expect(need).toBeGreaterThanOrEqual(48)
      expect(need).toBeLessThan(128)
    })
  })

  describe('estimateShortLandscapeCollapsedPreviewMetrics', () => {
    test('returns positive gap and overlap from export chrome', () => {
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 })
      const main = document.createElement('main')
      document.body.appendChild(main)
      Object.defineProperty(main, 'getBoundingClientRect', {
        value: () => ({ bottom: 334, top: 53, left: 0, right: 400, width: 400, height: 281 }),
      })
      const header = document.createElement('header')
      document.body.appendChild(header)
      Object.defineProperty(header, 'getBoundingClientRect', {
        value: () => ({ bottom: 53, top: 0, left: 0, right: 400, width: 400, height: 53 }),
      })
      const handle = document.createElement('div')
      handle.setAttribute('data-sheet-handle', '')
      Object.defineProperty(handle, 'offsetHeight', { value: 40 })
      document.body.appendChild(handle)
      const root = document.createElement('div')
      root.className = 'export-buttons-root'
      const primary = document.createElement('div')
      primary.className = 'export-buttons-primary'
      Object.defineProperty(primary, 'offsetHeight', { value: 40 })
      root.appendChild(primary)
      document.body.appendChild(root)

      const metrics = estimateShortLandscapeCollapsedPreviewMetrics(main, header)
      document.body.removeChild(main)
      document.body.removeChild(header)
      document.body.removeChild(handle)
      document.body.removeChild(root)

      expect(metrics).not.toBeNull()
      expect(metrics.gap).toBeGreaterThan(100)
      expect(metrics.overlap).toBeGreaterThan(0)
    })
  })

  describe('snapVhForExportContentPx', () => {
    test('adds slack px to handle and content', () => {
      const vh = snapVhForExportContentPx(80, 24)
      expect(vh).toBeGreaterThan(0)
      expect(vh).toBeLessThanOrEqual(100)
    })

    test('SNAP_FIT_SLACK_PX stays within fit-snap slack bounds', () => {
      expect(SNAP_FIT_SLACK_PX).toBeGreaterThanOrEqual(0)
      expect(SNAP_FIT_SLACK_PX).toBeLessThan(30)
    })
  })

  describe('shell fallbacks', () => {
    test('shell nav and safe-bottom use named fallbacks when vars are missing', () => {
      setRootStyle({ '--nav-height': '', '--safe-bottom': '' })
      expect(shellNavHeightPx()).toBe(FALLBACK_SHELL_NAV_HEIGHT_REM * remPx())
      expect(shellSafeBottomPx()).toBe(FALLBACK_SHELL_SAFE_BOTTOM_REM * remPx())
    })
  })
})