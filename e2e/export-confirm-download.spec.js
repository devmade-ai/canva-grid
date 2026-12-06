// Requirement: Export confirm dialog sets download filename and embedded image metadata.
// Approach: Playwright download event + exifr read-back on saved PNG.

import { test, expect } from '@playwright/test'
import fs from 'fs'
import exifr from 'exifr'
import { gotoAppReady, newPreparedContext } from './helpers/browser.js'

test.describe('Export confirm dialog @1280', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('edited name and creator appear in filename and PNG metadata', async ({ browser }) => {
    test.setTimeout(120_000)
    const context = await newPreparedContext(browser, { width: 1280, height: 800 })
    const page = await context.newPage()
    await gotoAppReady(page)

    const downloadBtn = page.getByRole('button', { name: /Download \(\./ })
    await downloadBtn.click()

    const dialog = page.getByTestId('export-confirm-dialog')
    await expect(dialog).toBeVisible()

    const fileNameInput = page.getByTestId('export-confirm-filename')
    await expect(fileNameInput).toBeFocused()
    await fileNameInput.fill('E2E Export Title')

    await page.getByTestId('export-confirm-creator').fill('E2E Author')

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 120_000 }),
      fileNameInput.press('Enter'),
    ])
    await expect(dialog).toBeHidden({ timeout: 60_000 })
    expect(download.suggestedFilename()).toBe('E2E Export Title.png')

    const filePath = await download.path()
    expect(filePath).toBeTruthy()
    const bytes = fs.readFileSync(filePath)
    const meta = await exifr.parse(bytes, { translateKeys: false })
    const title = meta?.Title ?? meta?.ImageDescription
    const author = meta?.Author ?? meta?.Artist
    expect(title).toBe('E2E Export Title')
    expect(author).toBe('E2E Author')

    await context.close()
  })
})