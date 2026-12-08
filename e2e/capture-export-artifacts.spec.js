// Optional: CAPTURE_ARTIFACTS=1 CI=1 npx playwright test e2e/capture-export-artifacts.spec.js
import { test } from '@playwright/test'
import { mkdirSync } from 'fs'
import { join } from 'path'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

const outDir = '/opt/cursor/artifacts'

async function previewHeight(page) {
  return page.evaluate(
    () => document.querySelector('[data-canvas-preview]')?.getBoundingClientRect().height ?? 0,
  )
}

test('capture export landscape review shots', async ({ browser }) => {
  test.skip(!process.env.CAPTURE_ARTIFACTS, 'set CAPTURE_ARTIFACTS=1 to run')

  const stamp = Date.now()
  mkdirSync(outDir, { recursive: true })

  {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(outDir, `export-844x390-collapsed-${stamp}.png`) })
    await context.close()
  }

  {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'More export options' }).click()
    await page.waitForTimeout(500)
    await page.screenshot({ path: join(outDir, `export-844x390-expanded-pdf-row-${stamp}.png`) })
    await context.close()
  }

  let portraitExpandedThenRotateH = 0
  {
    const context = await newPreparedContext(browser, { width: 390, height: 844, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'More export options' }).click()
    await page.waitForTimeout(500)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(900)
    portraitExpandedThenRotateH = await previewHeight(page)
    await page.screenshot({
      path: join(outDir, `export-844x390-after-portrait-expanded-rotate-${stamp}.png`),
    })
    await context.close()
  }

  {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
    await page.locator('[data-export-compact-primary] .export-more-toggle').click()
    await page.waitForTimeout(500)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(900)
    const portVis = await page.evaluate(() => {
      const pr = document.querySelector('[data-canvas-preview]')?.getBoundingClientRect()
      const sheetTop = document.querySelector('[aria-label="Tab controls"]')?.getBoundingClientRect().top
      return { height: pr?.height ?? 0, sheetTop: sheetTop ?? 0 }
    })
    await page.screenshot({
      path: join(outDir, `export-390x844-after-landscape-expanded-rotate-${stamp}.png`),
    })
    await context.close()
    process.stdout.write(`${JSON.stringify({ portraitAfter844Rotate: portVis })}\n`)
  }

  let lplExpandedH = 0
  {
    const context = await newPreparedContext(browser, { width: 844, height: 390, mobile: true })
    const page = await context.newPage()
    await gotoAppReady(page)
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await page.getByRole('button', { name: /^Download/ }).waitFor({ state: 'visible' })
    await page.getByRole('button', { name: 'More export options' }).click()
    await page.waitForTimeout(500)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(600)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.waitForTimeout(900)
    lplExpandedH = await previewHeight(page)
    await context.close()
  }

  process.stdout.write(
    `${JSON.stringify({ stamp, portraitExpandedThenRotateH, lplExpandedH })}\n`,
  )
})