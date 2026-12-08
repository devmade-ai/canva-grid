// Requirement: Phone landscape export drawer — compact row + design fully above sheet.
import { test, expect } from '@playwright/test'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

const PREVIEW_HEIGHT_TOLERANCE_PX = 2
const MIN_COLLAPSED_PREVIEW_BASE_HEIGHT = 390
const MIN_COLLAPSED_PREVIEW_AT_BASE_PX = 190

function minCollapsedPreviewHeightPx(viewportHeight) {
  const scaled = Math.round(
    MIN_COLLAPSED_PREVIEW_AT_BASE_PX * (viewportHeight / MIN_COLLAPSED_PREVIEW_BASE_HEIGHT),
  )
  // Shorter than the 844 baseline: chrome eats a few more px; keep checks meaningful not impossible.
  if (viewportHeight >= MIN_COLLAPSED_PREVIEW_BASE_HEIGHT) return scaled
  return Math.max(155, scaled - 12)
}

const SHORT_LANDSCAPE_VIEWPORTS = [
  { width: 844, height: 390, label: '844x390' },
  { width: 740, height: 360, label: '740x360' },
  { width: 667, height: 375, label: '667x375' },
]

async function readPreviewHeight(page) {
  return page.evaluate(
    () => document.querySelector('[data-canvas-preview]')?.getBoundingClientRect().height ?? 0,
  )
}

function expectHeightsNear(a, b, tolerance = PREVIEW_HEIGHT_TOLERANCE_PX) {
  expect(Math.abs(a - b)).toBeLessThanOrEqual(tolerance)
}

async function readDesignVisibility(page) {
  return page.evaluate(() => {
    const preview = document.querySelector('[data-canvas-preview]')
    const sheet = document.querySelector('[aria-label="Tab controls"]')
    const header = document.querySelector('header')
    const pr = preview?.getBoundingClientRect()
    const sheetTop = sheet?.getBoundingClientRect().top ?? window.innerHeight
    const headerBottom = header?.getBoundingClientRect().bottom ?? 0
    return {
      height: pr?.height ?? 0,
      top: pr?.top ?? 0,
      bottom: pr?.bottom ?? 0,
      left: pr?.left ?? 0,
      width: pr?.width ?? 0,
      sheetTop,
      headerBottom,
      fullyAboveSheet: pr ? pr.bottom <= sheetTop + 1 : false,
      belowHeader: pr ? pr.top >= headerBottom - 1 : false,
    }
  })
}

function expectCollapsedDesignVisible(vis, viewportHeight) {
  expect(vis.fullyAboveSheet).toBe(true)
  expect(vis.belowHeader).toBe(true)
  expect(vis.height).toBeGreaterThanOrEqual(minCollapsedPreviewHeightPx(viewportHeight))
}

async function expectExpandedUsesCollapsedPreviewSize(page, viewportHeight) {
  await expect.poll(async () => {
    const h = await readPreviewHeight(page)
    return h >= minCollapsedPreviewHeightPx(viewportHeight) && h > 120
  }, { timeout: 12_000 }).toBe(true)

  const expandedHeight = await readPreviewHeight(page)
  const vis = await readDesignVisibility(page)
  expect(vis.belowHeader).toBe(true)
  expect(vis.width).toBeGreaterThan(120)

  const primaryToggle = page.locator('.export-buttons-primary .export-more-toggle')
  if (await primaryToggle.count()) {
    if ((await primaryToggle.getAttribute('aria-expanded')) === 'true') {
      await primaryToggle.click()
      await page.waitForTimeout(500)
    }
  } else {
    await page.getByRole('button', { name: 'Fewer options' }).click()
    await page.waitForTimeout(500)
  }
  const collapsedHeight = await readPreviewHeight(page)
  expectHeightsNear(expandedHeight, collapsedHeight)
  const collapsedVis = await readDesignVisibility(page)
  expectCollapsedDesignVisible(collapsedVis, viewportHeight)
}

async function openExportCollapsed(page) {
  await page.getByRole('button', { name: 'Export', exact: true }).click()
  await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
  await page.waitForTimeout(600)
}

async function openExportMore(page) {
  const compactToggle = page.locator('[data-export-compact-primary] .export-more-toggle')
  if (await compactToggle.isVisible()) {
    await compactToggle.click()
  } else {
    await page.getByRole('button', { name: 'More export options' }).click()
  }
  await page.getByRole('button', { name: 'Save as PDF' }).waitFor({ state: 'visible', timeout: 8000 })
  await page.waitForTimeout(450)
}

let cachedFreshPortraitExpanded = null

async function readFreshPortraitExpandedBaseline(browser) {
  if (cachedFreshPortraitExpanded) return cachedFreshPortraitExpanded
  const context = await newPreparedContext(browser, { width: 390, height: 844, mobile: true })
  const page = await context.newPage()
  await gotoAppReady(page)
  await openExportCollapsed(page)
  await openExportMore(page)
  await page.waitForTimeout(600)
  cachedFreshPortraitExpanded = await readDesignVisibility(page)
  await context.close()
  return cachedFreshPortraitExpanded
}

async function expectPortraitExpandedMatchesFresh(page, fresh) {
  await expect.poll(async () => {
    const vis = await readDesignVisibility(page)
    return vis.height > 300 && vis.sheetTop > 350
  }, { timeout: 12_000 }).toBe(true)

  const vis = await readDesignVisibility(page)
  expectHeightsNear(vis.height, fresh.height)
  expectHeightsNear(vis.top, fresh.top)
  expectHeightsNear(vis.bottom, fresh.bottom)
  expectHeightsNear(vis.sheetTop, fresh.sheetTop)
}

async function readPreviewAndSheet(page) {
  const vis = await readDesignVisibility(page)
  return {
    previewHeight: vis.height,
    previewBottom: vis.bottom,
    sheetTop: vis.sheetTop,
    sheetOverlapsPreview: vis.sheetTop < vis.bottom - 1,
  }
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
    const isShown = (el) => {
      if (!el) return false
      const r = el.getBoundingClientRect()
      return r.width > 2 && r.height > 2 && el.offsetParent !== null
    }
    const pickShown = (selector) =>
      [...(root?.querySelectorAll(selector) ?? [])].find(isShown) ?? null

    const download = pickShown('.export-download-btn')
    const useJpg = [...(root?.querySelectorAll('button') ?? [])].find(
      (b) => isShown(b) && /^Use [A-Z0-9]+$/i.test((b.textContent || '').trim()),
    )
    const toggle = pickShown('.export-more-toggle')
    const join = pickShown('.join')
    const label = root?.querySelector('.export-format-label')
    const secondaryEl = root?.querySelector('.export-buttons-secondary')
    const sheetScroller = document.querySelector('[aria-label="Tab controls"] > div')
    const nav = document.querySelector('.dock')
    const rect = (el) => (el ? el.getBoundingClientRect() : null)

    const secondaryButtons = secondaryEl
      ? [...secondaryEl.querySelectorAll('button')].filter(
          (b) =>
            !b.classList.contains('export-more-toggle')
            && isShown(b)
            && !b.closest('[data-testid="export-confirm-dialog"]'),
        )
      : []
    const fullyVisibleSecondary = secondaryButtons.filter((b) => isFullyVisible(b, 40))

    const dr = rect(download)
    const tr = rect(toggle)
    const nr = rect(nav)
    const labelShown = label && label.offsetParent !== null
    const maxBottom = nr ? nr.top + 1 : window.innerHeight
    const aboveNav = (el, minH = 40) => {
      if (!el || !isShown(el)) return false
      const r = el.getBoundingClientRect()
      return r.height >= minH && r.width >= minH && r.top >= -1 && r.bottom <= maxBottom + 3
    }

    const pdfQualityToggle = pickShown('.export-pdf-quality-toggle')
    const compactFormatButtons = [
      ...(root?.querySelectorAll(
        '[data-export-compact-primary] [data-testid^="export-format-"]',
      ) ?? []),
    ].filter(isShown)

    return {
      sheetScrollTop: sheetScroller?.scrollTop ?? null,
      downloadOk: aboveNav(download, 40),
      useJpgOk: useJpg ? aboveNav(useJpg, 40) : true,
      toggleOk: toggle ? aboveNav(toggle, 40) : false,
      joinOk: (() => {
        if (!join || !isShown(join)) return false
        const r = join.getBoundingClientRect()
        return r.height >= 32 && r.width >= 20 && r.top >= -1 && r.bottom <= maxBottom + 3
      })(),
      pdfQualityToggleOk: pdfQualityToggle ? aboveNav(pdfQualityToggle, 40) : true,
      formatPillsOk:
        compactFormatButtons.length >= 3 &&
        compactFormatButtons.every((b) => aboveNav(b, 40)),
      labelOk: labelShown ? isFullyVisible(label, 12) : true,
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

for (const vp of SHORT_LANDSCAPE_VIEWPORTS) {
  test.describe(`Export drawer short landscape @${vp.label}`, () => {
    test('collapsed: design fully visible above compact sheet', async ({ browser }) => {
      const context = await newPreparedContext(browser, { width: vp.width, height: vp.height, mobile: true })
      const page = await context.newPage()
      await gotoAppReady(page)
      await openExportCollapsed(page)

      const vis = await readDesignVisibility(page)
      expectCollapsedDesignVisible(vis, vp.height)

      const layout = await readExportLandscapeLayout(page)
      expect(layout.downloadOk).toBe(true)
      expect(layout.joinOk).toBe(true)
      expect(layout.toggleOk).toBe(true)
      expect(layout.formatPillsOk).toBe(true)

      await context.close()
    })

    test('expanded: design rect matches collapsed', async ({ browser }) => {
      const context = await newPreparedContext(browser, { width: vp.width, height: vp.height, mobile: true })
      const page = await context.newPage()
      await gotoAppReady(page)
      await openExportCollapsed(page)
      const collapsed = await readDesignVisibility(page)
      expectCollapsedDesignVisible(collapsed, vp.height)

      await openExportMore(page)
      const expanded = await readDesignVisibility(page)
      expectHeightsNear(expanded.height, collapsed.height)
      expectHeightsNear(expanded.top, collapsed.top)
      expectHeightsNear(expanded.bottom, collapsed.bottom)
      expect(expanded.sheetTop).toBeLessThan(expanded.bottom)

      const expandedLayout = await readExportLandscapeLayout(page)
      expect(expandedLayout.formatPillsOk).toBe(true)

      await context.close()
    })
  })
}

test.describe('Export drawer short landscape @844x390', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('expanded: primary pinned; secondary scrolls with two items visible', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    const collapsedHeight = await readPreviewHeight(page)
    await openExportMore(page)

    let layout = await readExportLandscapeLayout(page)
    let preview = await readPreviewAndSheet(page)
    expect(layout.toggleOk).toBe(true)
    expect(layout.formatPillsOk).toBe(true)
    expect(layout.fullyVisibleSecondaryCount).toBeGreaterThanOrEqual(2)
    expect(layout.pdfQualityToggleOk).toBe(true)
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

    await context.close()
  })

  test('expanded scrolled to end: Download fully visible and primary row pinned', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    const collapsedHeight = await readPreviewHeight(page)
    await openExportMore(page)
    await page.locator('.export-buttons-secondary').evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect.poll(async () => {
      const layout = await readExportLandscapeLayout(page)
      return layout.lastSecondaryAboveNav && layout.downloadOk
    }, { timeout: 8000 }).toBe(true)

    expectHeightsNear((await readPreviewHeight(page)), collapsedHeight)
    expect((await readExportLandscapeLayout(page)).downloadOk).toBe(true)

    await context.close()
  })
})

test.describe('Export drawer latch edge cases', () => {
  test.use({ isMobile: true, hasTouch: true })

  test('rotation 844×390 → portrait → 844×390 keeps collapsed design visible', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    const collapsed844 = await readDesignVisibility(page)
    expectCollapsedDesignVisible(collapsed844, 390)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(500)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(600)
    await expect.poll(async () => {
      const vis = await readDesignVisibility(page)
      return vis.fullyAboveSheet && vis.height >= minCollapsedPreviewHeightPx(390)
    }, { timeout: 10_000 }).toBe(true)

    await context.close()
  })

  test('setViewportSize while expanded keeps design rect stable', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    const baseline = await readDesignVisibility(page)
    await openExportMore(page)

    await page.setViewportSize({ width: 800, height: 390 })
    await page.waitForTimeout(600)
    let vis = await readDesignVisibility(page)
    expectHeightsNear(vis.height, baseline.height)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(600)
    vis = await readDesignVisibility(page)
    expectHeightsNear(vis.height, baseline.height)
    expect(vis.sheetTop).toBeLessThan(vis.bottom)

    await context.close()
  })

  test('portrait expanded rotate to 844×390 while expanded keeps collapsed preview size', async ({
    browser,
  }) => {
    const context = await newPreparedContext(browser, { width: 390, height: 844, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    await page.getByRole('button', { name: 'More export options' }).click()
    await page.waitForTimeout(500)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(800)
    await expectExpandedUsesCollapsedPreviewSize(page, 390)

    await context.close()
  })

  test('844×390 expanded → portrait → 844×390 while expanded keeps collapsed preview size', async ({
    browser,
  }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    await openExportMore(page)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(600)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(800)
    await expectExpandedUsesCollapsedPreviewSize(page, 390)

    await context.close()
  })

  test.describe.configure({ mode: 'serial' })
  let freshPortraitExpandedLatch = null

  test.beforeAll(async ({ browser }) => {
    freshPortraitExpandedLatch = await readFreshPortraitExpandedBaseline(browser)
  })

  for (const vp of SHORT_LANDSCAPE_VIEWPORTS) {
    test(`expanded @${vp.label} → portrait while expanded matches fresh portrait expand`, async ({
      browser,
    }) => {
      const fresh = freshPortraitExpandedLatch
      const context = await newPreparedContext(browser, {
        width: vp.width,
        height: vp.height,
        mobile: true,
      })
      const page = await context.newPage()
      await gotoAppReady(page)
      await openExportCollapsed(page)
      await openExportMore(page)

      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(900)
      await expectPortraitExpandedMatchesFresh(page, fresh)

      await context.close()
    })
  }

  test('portrait expanded then rotate to 844×390: collapsed visibility', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 390, height: 844, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await openExportCollapsed(page)
    await page.getByRole('button', { name: 'More export options' }).click()
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Fewer options' }).click()
    await page.waitForTimeout(400)

    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(800)
    const vis = await readDesignVisibility(page)
    expectCollapsedDesignVisible(vis, 390)

    await context.close()
  })
})