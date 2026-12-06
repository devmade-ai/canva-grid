// Requirement: Filename sanitization shared by export helpers and confirm modal (no heavy deps)
// Approach: Small module so dialog tests avoid pulling html-to-image / fontEmbed chain
// Alternatives:
//   - Import exportHelpers in modal: Rejected — Jest dialog suite fails on fonts.ts resolution

export const FILENAME_UNSAFE_CHARS = /[\\/:*?"<>|]/g
export const MAX_EXPORT_BASE_NAME_LENGTH = 120

export function sanitizeExportFilename(name) {
  return String(name || '')
    .replace(FILENAME_UNSAFE_CHARS, '')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/g, '')
    .trim()
}

/** Trim base name to MAX length; drop trailing spaces/hyphens after cut. */
export function clampExportBaseName(name) {
  let s = sanitizeExportFilename(name)
  if (s.length <= MAX_EXPORT_BASE_NAME_LENGTH) return s
  s = s.slice(0, MAX_EXPORT_BASE_NAME_LENGTH).replace(/[\s-]+$/g, '').trim()
  return s || 'export'
}

export function resolveExportBaseName(userInput, generatedBase) {
  const sanitizedUser = sanitizeExportFilename(userInput)
  if (sanitizedUser) return clampExportBaseName(sanitizedUser)
  const sanitizedGenerated = sanitizeExportFilename(generatedBase)
  if (sanitizedGenerated) return clampExportBaseName(sanitizedGenerated)
  return 'export'
}