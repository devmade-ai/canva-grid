// Requirement: Phone landscape export drawer keeps primary row visible while secondary scrolls.
import { test, expect } from '@playwright/test'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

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
      const surface = document.querySelector('[data-canvas-preview]')
      const surfaceRect = surface?.getBoundingClientRect()
      const sheetTop = sheet?.getBoundingClientRect().top ?? window.innerHeight
      return {
        slackPx: visibleSheet - contentNeed,
        previewHeight: surfaceRect?.height ?? 0,
        previewFullyAboveSheet: surfaceRect ? surfaceRect.bottom <= sheetTop + 1 : false,
      }
    })
    expect(sheetFit.slackPx).toBeLessThanOrEqual(24)
    expect(sheetFit.slackPx).toBeGreaterThanOrEqual(-4)
    expect(sheetFit.previewHeight).toBeGreaterThanOrEqual(90)
    expect(sheetFit.previewFullyAboveSheet).toBe(true)

    await context.close()
  })

  test('expanded: primary pinned; secondary scrolls with two items visible', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(400)

    let layout = await readExportLandscapeLayout(page)
    let preview = await readPreviewAndSheet(page)
    expect(layout.toggleOk).toBe(true)
    expect(layout.fullyVisibleSecondaryCount).toBeGreaterThanOrEqual(2)
    expect(preview.previewHeight).toBeGreaterThanOrEqual(90)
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
    expect(preview.previewHeight).toBeGreaterThanOrEqual(90)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await context.close()
  })

  test('expanded scrolled to end: Download fully visible and primary row pinned', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })
    await page.waitForTimeout(400)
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
    expect(preview.previewHeight).toBeGreaterThanOrEqual(90)
    expect(preview.sheetOverlapsPreview).toBe(true)

    await context.close()
  })

  test('expanded overlay: preview keeps collapsed height while sheet draws over it', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.waitForTimeout(700)
    const collapsed = await readPreviewAndSheet(page)
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(500)
    const expanded = await readPreviewAndSheet(page)

    expect(collapsed.previewHeight).toBeGreaterThanOrEqual(90)
    expect(expanded.previewHeight).toBeGreaterThanOrEqual(90)
    expect(expanded.sheetOverlapsPreview).toBe(true)
    expect(expanded.previewBottom).toBeGreaterThan(expanded.sheetTop + 40)
    expect(Math.abs(expanded.previewHeight - collapsed.previewHeight)).toBeLessThanOrEqual(4)

    await context.close()
  })

  test('collapse after expand: preview rescales to at least 90px tall', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Fewer options' }).click()
    await expect(page.getByRole('button', { name: 'More export options' })).toBeVisible()
    await page.waitForTimeout(600)

    const preview = await page.evaluate(() => {
      const surface = document.querySelector('[data-canvas-preview]')
      const sheet = document.querySelector('[aria-label="Tab controls"]')
      const r = surface?.getBoundingClientRect()
      const sheetTop = sheet?.getBoundingClientRect().top ?? window.innerHeight
      return {
        height: r?.height ?? 0,
        fullyAboveSheet: r ? r.bottom <= sheetTop + 1 : false,
      }
    })
    expect(preview.height).toBeGreaterThanOrEqual(90)
    expect(preview.fullyAboveSheet).toBe(true)

    await context.close()
  })
})