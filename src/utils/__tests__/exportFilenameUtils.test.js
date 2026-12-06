import { describe, test, expect } from '@jest/globals'
import {
  resolveExportBaseName,
  sanitizeExportFilename,
  clampExportBaseName,
  MAX_EXPORT_BASE_NAME_LENGTH,
} from '../exportFilenameUtils.js'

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

  test('clampExportBaseName limits length and trims trailing hyphen', () => {
    const long = `a-${'x'.repeat(MAX_EXPORT_BASE_NAME_LENGTH)}`
    const clamped = clampExportBaseName(long)
    expect(clamped.length).toBeLessThanOrEqual(MAX_EXPORT_BASE_NAME_LENGTH)
    expect(clamped.endsWith('-')).toBe(false)
    expect(clamped.endsWith(' ')).toBe(false)
  })

  test('resolveExportBaseName applies clamp to user edits', () => {
    const user = 'U'.repeat(200)
    expect(resolveExportBaseName(user, 'gen').length).toBeLessThanOrEqual(MAX_EXPORT_BASE_NAME_LENGTH)
  })
})