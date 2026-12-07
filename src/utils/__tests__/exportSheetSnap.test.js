/** @jest-environment jsdom */
import { describe, expect, test, beforeEach, afterEach } from '@jest/globals'
import {
  readCssLengthPx,
  remPx,
  mainOverlayPxForExportSnap,
  sheetTopPxForExportSnap,
  measureExportCollapsedScrollerNeedPx,
  snapVhForExportContentPx,
  SNAP_FIT_SLACK_PX,
  FALLBACK_SHELL_NAV_HEIGHT_REM,
  FALLBACK_SHELL_SAFE_BOTTOM_REM,
  shellNavHeightPx,
  shellSafeBottomPx,
} from '../exportSheetSnap.js'

function setRootStyle(vars = {}, fontSizePx = 16) {
  const el = document.documentElement
  el.style.fontSize = `${fontSizePx}px`
  for (const [key, value] of Object.entries(vars)) {
    el.style.setProperty(key, value)
  }
}

describe('exportSheetSnap', () => {
  const originalInnerHeight = window.innerHeight

  beforeEach(() => {
    setRootStyle({
      '--nav-height': '3.5rem',
      '--safe-bottom': '0px',
      '--app-height': '390px',
    })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390, writable: true })
  })

  afterEach(() => {
    document.documentElement.removeAttribute('style')
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight, writable: true })
  })

  describe('readCssLengthPx', () => {
    test('parses px and rem custom properties', () => {
      setRootStyle({ '--nav-height': '56px', '--safe-bottom': '1.25rem' })
      expect(readCssLengthPx('--nav-height', 0)).toBe(56)
      expect(readCssLengthPx('--safe-bottom', 0)).toBe(20)
    })

    test('uses fallback when variable is missing', () => {
      setRootStyle({ '--nav-height': '' })
      expect(readCssLengthPx('--nav-height', FALLBACK_SHELL_NAV_HEIGHT_REM)).toBe(56)
    })

    test('shell nav and safe-bottom use named fallbacks when vars are missing', () => {
      setRootStyle({ '--nav-height': '', '--safe-bottom': '' })
      expect(shellNavHeightPx()).toBe(FALLBACK_SHELL_NAV_HEIGHT_REM * remPx())
      expect(shellSafeBottomPx()).toBe(FALLBACK_SHELL_SAFE_BOTTOM_REM * remPx())
    })

    test('rejects vh and calc() with fallback', () => {
      setRootStyle({ '--nav-height': '10vh', '--safe-bottom': 'calc(1rem + 2px)' })
      expect(readCssLengthPx('--nav-height', 2)).toBe(32)
      expect(readCssLengthPx('--safe-bottom', 1)).toBe(16)
    })
  })

  describe('mainOverlayPxForExportSnap', () => {
    test('returns non-negative overlay for typical short-landscape snap', () => {
      const mainBottom = 334
      const snapVh = snapVhForExportContentPx(168, 44)
      const overlay = mainOverlayPxForExportSnap(snapVh, mainBottom)
      expect(overlay).toBeGreaterThan(80)
      expect(overlay).toBeLessThan(mainBottom)
      expect(sheetTopPxForExportSnap(snapVh)).toBeLessThan(mainBottom)
    })

    test('estimates main bottom when not passed', () => {
      const snapVh = 52
      expect(mainOverlayPxForExportSnap(snapVh, 0)).toBeGreaterThan(0)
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

      const secondary = document.createElement('div')
      secondary.setAttribute('data-export-secondary', '')
      secondary.className = 'export-buttons-secondary border-t pt-2'
      secondary.style.paddingTop = '8px'
      secondary.style.borderTopWidth = '1px'

      const toggle = document.createElement('button')
      toggle.className = 'export-more-toggle'
      Object.defineProperty(toggle, 'offsetHeight', { value: 44 })
      secondary.appendChild(toggle)
      root.appendChild(secondary)

      document.body.appendChild(root)

      const need = measureExportCollapsedScrollerNeedPx(root, { moreOpen: true })
      expect(need).toBeGreaterThan(44 + 44 + 56)
      expect(need).toBeLessThan(250)

      document.body.removeChild(root)
    })
  })

  describe('snapVhForExportContentPx', () => {
    test('includes SNAP_FIT_SLACK_PX in snap height', () => {
      const H = 390
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: H, writable: true })
      const scroller = 160
      const handle = 44
      const raw = ((handle + scroller + SNAP_FIT_SLACK_PX) / H) * 100
      expect(snapVhForExportContentPx(scroller, handle)).toBeGreaterThanOrEqual(Math.ceil(raw * 10) / 10 - 0.1)
    })
  })

  test('remPx reads root font size', () => {
    setRootStyle({}, 20)
    expect(remPx()).toBe(20)
  })
})