// Requirement: Phone landscape export drawer keeps primary row visible while secondary scrolls.
import { test, expect } from '@playwright/test'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

test.describe('Export drawer short landscape @844x390', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true })

  test('primary row stays visible; secondary scrolls without overlap', async ({ browser }) => {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)

    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download \(\./ }).waitFor({ state: 'visible' })

    await page.getByRole('button', { name: 'More export options' }).click()
    await expect(page.getByRole('button', { name: 'Fewer options' })).toBeVisible()

    const secondary = page.locator('.export-buttons-secondary')
    await secondary.evaluate((el) => { el.scrollTop = el.scrollHeight })

    const layout = await page.evaluate(() => {
      const root = document.querySelector('.export-buttons-root')
      const download = root?.querySelector('.export-download-btn')
      const useJpg = [...(root?.querySelectorAll('button') ?? [])].find((b) =>
        /^Use [A-Z0-9]+$/i.test((b.textContent || '').trim()),
      )
      const toggle = [...(root?.querySelectorAll('button') ?? [])].find((b) =>
        /Fewer options|More export options/.test(b.textContent || ''),
      )
      const join = root?.querySelector('.join')
      const label = root?.querySelector('.export-format-label')
      const secondaryEl = root?.querySelector('.export-buttons-secondary')
      const sheetScroller = document.querySelector('[aria-label="Tab controls"] > div.overflow-y-auto')
      const multiZip = [...(secondaryEl?.querySelectorAll('button') ?? [])].find((b) =>
        /Multiple Platforms \(ZIP\)/.test(b.textContent || ''),
      )
      const nav = document.querySelector('.dock')
      const vh = window.innerHeight

      const rect = (el) => (el ? el.getBoundingClientRect() : null)
      const dr = rect(download)
      const ur = rect(useJpg)
      const tr = rect(toggle)
      const jr = rect(join)
      const lr = rect(label)
      const mr = rect(multiZip)
      const nr = rect(nav)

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

      return {
        sheetScrollTop: sheetScroller?.scrollTop ?? null,
        downloadInView: dr ? dr.top >= 0 && dr.bottom <= vh : false,
        useJpgInView: ur ? ur.top >= 0 && ur.bottom <= vh : false,
        toggleOverlapsDownload: overlaps(tr, dr),
        joinOverlapsDownload: overlaps(jr, dr),
        labelOverlapsDownload: overlaps(lr, dr),
        multiAboveNav: mr && nr ? mr.bottom <= nr.top : null,
        multiFullyVisible: mr ? mr.top >= 0 && mr.bottom <= vh : null,
      }
    })

    expect(layout.sheetScrollTop).toBe(0)
    expect(layout.downloadInView).toBe(true)
    expect(layout.useJpgInView).toBe(true)
    expect(layout.toggleOverlapsDownload).toBe(false)
    expect(layout.joinOverlapsDownload).toBe(false)
    expect(layout.labelOverlapsDownload).toBe(false)
    expect(layout.multiAboveNav).toBe(true)
    expect(layout.multiFullyVisible).toBe(true)

    await context.close()
  })
})