// Requirement: Phone landscape export drawer keeps primary row visible while secondary scrolls.
import { test, expect } from '@playwright/test'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

const PREVIEW_HEIGHT_TOLERANCE_PX = 2

async function readPreviewHeight(page) {
  return page.evaluate(
    () => document.querySelector('[data-canvas-preview]')?.getBoundingClientRect().height ?? 0,
  )
}

/** Baseline: same main-area scale as when the bottom sheet is closed (Presets tab). */
async function measureNoSheetPreviewHeight(page) {
  await page.getByRole('button', { name: 'Presets', exact: true }).click()
  await page.waitForTimeout(500)
  return readPreviewHeight(page)
}

function expectHeightsNear(a, b, tolerance = PREVIEW_HEIGHT_TOLERANCE_PX) {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance)
}

async function openExportCollapsed(page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })
  await page.waitForTimeout(600)
}

async function openExportMore(page) {
  await page.getByRole('button', { name: 'More export options' }).click()
  await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
  await page.waitForTimeout(450)
}

async function readPreviewAndSheet(page) {
  return page.evaluate(() => {
    const surface = document.querySelector('[data-canvas-preview]')
    const sheet = document.querySelector('[aria-label="Tab controls"]')
    const surfaceRect = surface?.getBoundingClientRect()
    const sheetTop = sheet?.getBoundingClientRect().top ?? window.innerHeight
    return {
      previewHeight: surfaceRect?.height ?? 0,
      previewBottom: surfaceRect?.bottom ?? 0,
      sheetTop,
      previewFullyAboveSheet: surfaceRect ? surfaceRect.bottom <= sheetTop + 1 : false,
      sheetOverlapsPreview: surfaceRect ? sheetTop < surfaceRect.bottom - 1 : false,
    }
  })
}

async function readExportLandscapeLayout(page) {
  return page.evaluate(() => {
    const isFullyVisible = (el, minHeight = 40) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      if (r.height < minHeight || r.width < 4) return false
      if (r.top < 0 || r.left < 0 || r.bottom > window.innerHeight || r.right > window.innerWidth) return false
      let node = el.parentElement
      while (node && node !== document.body) {
        const style = getComputedStyle(node)
        const clipsY = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowY)
        const clipsX = ['auto', 'scroll', 'hidden', 'clip'].includes(style.overflowX)
        if (clipsY || clipsX) {
          const cr = node.getBoundingClientRect()
          if (r.top < cr.top - 1 || r.bottom > cr.bottom + 1 || r.left < cr.left - 1 || r.right > cr.right + 1) {
            return false
          }
        }
        node = node.parentElement
      }
      return true
    }

    const overlaps = (a, b) => {
      if (!a || !b) return false
      const overlap = !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right)
      if (!overlap) return false
      const ix = Math.max(a.left, b.left)
      const iy = Math.max(a.top, b.top)
      const iw = Math.min(a.right, b.right) - ix
      const ih = Math.min(a.bottom, b.bottom) - iy
      return iw > 2 && ih > 2
    }

    const root = document.querySelector('.export-buttons-root')
    const download = root?.querySelector('.export-download-btn')
    const useJpg = [...(root?.querySelectorAll('button') ?? [])].find((b) =>
      /^Use [A-Z0-9]+$/i.test((b.textContent || '').trim()),
    )
    const toggle = root?.querySelector('.export-more-toggle')
    const join = root?.querySelector('.join')
    const label = root?.querySelector('.export-format-label')
    const secondaryEl = root?.querySelector('.export-buttons-secondary')
    const sheetScroller = document.querySelector('[aria-label="Tab controls"] > div')
    const nav = document.querySelector('.dock')
    const rect = (el) => (el ? el.getBoundingClientRect() : null)

    const secondaryButtons = secondaryEl
      ? [...secondaryEl.querySelectorAll('button')].filter((b) => !b.classList.contains('export-more-toggle'))
      : []
    const fullyVisibleSecondary = secondaryButtons.filter(isFullyVisible)

    const dr = rect(download)
    const tr = rect(toggle)
    const nr = rect(nav)

    return {
      sheetScrollTop: sheetScroller?.scrollTop ?? null,
      downloadOk: isFullyVisible(download),
      useJpgOk: useJpg ? isFullyVisible(useJpg) : true,
      toggleOk: isFullyVisible(toggle),
      joinOk: isFullyVisible(join),
      labelOk: isFullyVisible(label, 12),
      toggleOverlapsDownload: overlaps(tr, dr),
      joinOverlapsDownload: overlaps(rect(join), dr),
      fullyVisibleSecondaryCount: fullyVisibleSecondary.length,
      lastSecondaryAboveNav: (() => {
        const last = secondaryButtons[secondaryButtons.length - 1]
        const lr = rect(last)
        return lr && nr ? lr.bottom <= nr.top + 1 : null
      })(),
    }
  })
}

test.describe('Export drawer short landscape @844x390', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('default: primary row and More options toggle fully visible', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })
    await page.waitForTimeout(600)

    const layout = await readExportLandscapeLayout(page)

    expect(layout.sheetScrollTop).toBe(0)
    expect(layout.downloadOk).toBe(true)
    expect(layout.useJpgOk).toBe(true)
    expect(layout.joinOk).toBe(true)
    expect(layout.labelOk).toBe(true)
    expect(layout.toggleOk).toBe(true)
    expect(layout.toggleOverlapsDownload).toBe(false)

    const sheetFit = await page.evaluate(() => {
      const sheet = document.querySelector('[aria-label="Tab controls"]')
      const exportRoot = document.querySelector('.export-buttons-root')
      const handle = document.querySelector('[data-sheet-handle]')
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
      const contentNeed = (handle?.offsetHeight ?? 0) + exportRoot.offsetHeight + rem
      const visibleSheet = window.innerHeight - sheet.getBoundingClientRect().top
      return { slackPx: visibleSheet - contentNeed }
    })
    expect(sheetFit.slackPx).toBeLessThanOrEqual(24)
    expect(sheetFit.slackPx).toBeGreaterThanOrEqual(-4)
    expectHeightsNear(await readPreviewHeight(page), noSheetHeight)

    await context.close()
  })

  test('expanded: primary pinned; secondary scrolls with two items visible', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    const collapsedHeight = await readPreviewHeight(page)
    expectHeightsNear(collapsedHeight, noSheetHeight)
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(400)

    let layout = await readExportLandscapeLayout(page)
    let preview = await readPreviewAndSheet(page)
    expect(layout.toggleOk).toBe(true)
    expect(layout.fullyVisibleSecondaryCount).toBeGreaterThanOrEqual(2)
    expectHeightsNear(preview.previewHeight, collapsedHeight)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await page.locator('.export-buttons-secondary').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await page.waitForTimeout(200)
    layout = await readExportLandscapeLayout(page)
    preview = await readPreviewAndSheet(page)

    expect(layout.sheetScrollTop).toBe(0)
    expect(layout.downloadOk).toBe(true)
    expect(layout.useJpgOk).toBe(true)
    expect(layout.joinOverlapsDownload).toBe(false)
    expect(layout.fullyVisibleSecondaryCount).toBeGreaterThanOrEqual(2)
    expect(layout.lastSecondaryAboveNav).toBe(true)
    expectHeightsNear(preview.previewHeight, collapsedHeight)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await context.close()
  })

  test('expanded scrolled to end: Download fully visible and primary row pinned', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })
    await page.waitForTimeout(400)
    const collapsedHeight = await readPreviewHeight(page)
    expectHeightsNear(collapsedHeight, noSheetHeight)
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(300)
    await page.locator('.export-buttons-secondary').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect.poll(async () => {
      const layout = await readExportLandscapeLayout(page)
      return layout.lastSecondaryAboveNav && layout.downloadOk
    }, { timeout: 8000 }).toBe(true)

    const layout = await readExportLandscapeLayout(page)
    const preview = await readPreviewAndSheet(page)
    expect(layout.sheetScrollTop).toBe(0)
    expect(layout.useJpgOk).toBe(true)
    expect(layout.joinOk).toBe(true)
    expect(layout.labelOk).toBe(true)
    expect(layout.joinOverlapsDownload).toBe(false)
    expectHeightsNear(preview.previewHeight, collapsedHeight)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await context.close()
  })

  test('expanded overlay: preview keeps collapsed height while sheet draws over it', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.waitForTimeout(700)
    const collapsed = await readPreviewAndSheet(page)
    expectHeightsNear(collapsed.previewHeight, noSheetHeight)
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(500)
    const expanded = await readPreviewAndSheet(page)

    expectHeightsNear(expanded.previewHeight, collapsed.previewHeight)
    expect(expanded.sheetOverlapsPreview).toBe(true)
    expect(expanded.previewBottom).toBeGreaterThan(expanded.sheetTop + 40)

    await context.close()
  })

  test('collapse after expand: preview stays full main height', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Fewer options' }).click()
    await expect(page.getByRole('button', { name: 'More export options' })).toBeVisible()
    await page.waitForTimeout(600)

    expectHeightsNear(await readPreviewHeight(page), noSheetHeight)

    await context.close()
  })
})

test.describe('Export drawer latch edge cases', () => {
  test.use({ isMobile: true, hasTouch: true })

  test('rotation 844×390 → portrait → 844×390 keeps full-height preview', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheet844 = await measureNoSheetPreviewHeight(page)
    await openExportCollapsed(page)
    expectHeightsNear((await readPreviewAndSheet(page)).previewHeight, noSheet844)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(500)
    const portrait = await readPreviewAndSheet(page)
    expect(portrait.previewHeight).toBeGreaterThanOrEqual(120)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(600)
    expectHeightsNear((await readPreviewAndSheet(page)).previewHeight, noSheet844)

    await context.close()
  })

  test('expanded, switch tab and return, expand again: full height and overlap hold', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.waitForTimeout(500)
    await openExportMore(page)
    const first = await readPreviewAndSheet(page)
    expectHeightsNear(first.previewHeight, noSheetHeight)
    expect(first.sheetOverlapsPreview).toBe(true)

    await page.getByRole('button', { name: 'Presets', exact: true }).click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })
    await page.waitForTimeout(500)
    await openExportMore(page)
    const second = await readPreviewAndSheet(page)
    expectHeightsNear(second.previewHeight, noSheetHeight)
    expect(second.sheetOverlapsPreview).toBe(true)
    expectHeightsNear(second.previewHeight, first.previewHeight)

    await context.close()
  })

  test('setViewportSize while expanded keeps full-height preview and sheet overlap', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    const noSheetHeight = await measureNoSheetPreviewHeight(page)
    await openExportCollapsed(page)
    await openExportMore(page)
    expectHeightsNear((await readPreviewHeight(page)), noSheetHeight)

    await page.setViewportSize({ width: 800, height: 390 })
    await page.waitForTimeout(600)
    let preview = await readPreviewAndSheet(page)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(600)
    preview = await readPreviewAndSheet(page)
    expectHeightsNear(preview.previewHeight, noSheetHeight)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await context.close()
  })

  test('portrait expanded then rotate to 844×390: full-height preview with sheet overlay', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 390, height: 844, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(400)
    const noSheet844 = await measureNoSheetPreviewHeight(page)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await openExportMore(page)

    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible({ timeout: 10000 })
    await expect.poll(async () => {
      const h = await readPreviewHeight(page)
      return Math.abs(h - noSheet844) <= PREVIEW_HEIGHT_TOLERANCE_PX
    }, { timeout: 10_000 }).toBe(true)

    await context.close()
  })
})