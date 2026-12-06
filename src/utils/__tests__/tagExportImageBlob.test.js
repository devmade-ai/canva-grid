/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest } from '@jest/globals'
import { tagExportImageBlob } from '../tagExportImageBlob.js'

describe('tagExportImageBlob', () => {
  test('console.error and returns original blob when embed throws', async () => {
    const blob = new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/webp' })
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    const out = await tagExportImageBlob({
      embedExportImageMetadata: async () => {
        throw new Error('fs is not defined')
      },
      blob,
      exportFormat: 'webp',
      metadata: { title: 't', creatorName: 'a' },
    })
    expect(out).toBe(blob)
    expect(errSpy).toHaveBeenCalled()
    const combined = errSpy.mock.calls.map((c) => c.join(' ')).join(' ')
    expect(combined).toMatch(/metadata embed failed/i)
    errSpy.mockRestore()
  })
})