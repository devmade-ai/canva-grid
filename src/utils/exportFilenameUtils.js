// Requirement: Filename sanitization shared by export helpers and confirm modal (no heavy deps)
// Approach: Small module so dialog tests avoid pulling html-to-image / fontEmbed chain
// Alternatives:
//   - Import exportHelpers in modal: Rejected — Jest dialog suite fails on fonts.ts resolution

export const FILENAME_UNSAFE_CHARS = /[\\/:*?"<>|]/g

export function sanitizeExportFilename(name) {
  return String(name || '')
    .replace(FILENAME_UNSAFE_CHARS, '')
    .replace(/\s+/g, ' ')
    .replace(/[.\s]+$/g, '')
    .trim()
}

export function resolveExportBaseName(userInput, generatedBase) {
  const sanitizedUser = sanitizeExportFilename(userInput)
  if (sanitizedUser) return sanitizedUser
  const sanitizedGenerated = sanitizeExportFilename(generatedBase)
  if (sanitizedGenerated) return sanitizedGenerated
  return 'export'
}