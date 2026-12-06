import { describe, test, expect } from '@jest/globals'
import { resolveExportBaseName, sanitizeExportFilename } from '../exportFilenameUtils.js'

describe('exportFilenameUtils', () => {
  test('sanitizeExportFilename strips illegal characters', () => {
    expect(sanitizeExportFilename('a/b:c')).toBe('abc')
  })

  test('resolveExportBaseName prefers user input', () => {
    expect(resolveExportBaseName('Custom', 'generated')).toBe('Custom')
  })

  test('resolveExportBaseName falls back when user empty', () => {
    expect(resolveExportBaseName('  ', 'generated')).toBe('generated')
  })
})