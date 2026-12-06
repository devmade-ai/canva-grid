// Export helper utilities — pure functions and constants used by ExportButtons.
// Extracted to keep the component focused on UI and to enable reuse/testing.

import { toCanvas } from 'html-to-image'
import { getEmbeddedFontCSS } from './fontEmbed'
import { debugLog } from './debugLog'
import { getCellInfo } from './cellUtils'
import {
  FILENAME_UNSAFE_CHARS,
  sanitizeExportFilename,
  resolveExportBaseName,
  clampExportBaseName,
} from './exportFilenameUtils.js'

export { sanitizeExportFilename, resolveExportBaseName, clampExportBaseName }

// Bridge fontEmbed's per-weight / per-font warning callback to the structured
// debug log. Silent degradation in the field is what produced the original
// CORS noise — surfacing partial failures preserves observability.
const logFontWarning = (msg) =>
  debugLog('export', 'font-embed-warning', { msg }, 'warn')

// Requirement: Export in multiple image formats (PNG, JPG, WebP)
// Approach: Format toggle above export buttons, shared captureElement helper
// Why: Different platforms recommend different formats. JPG for photos (smaller),
//   PNG for text/graphics (lossless), WebP for best compression.
// Alternatives:
//   - Always PNG: Rejected - users asked for format choice, platforms recommend JPG
//   - Auto-detect from platform: Rejected - user should have final say

export const FORMAT_OPTIONS = [
  { id: 'png', label: 'PNG', description: 'Lossless, best for text & graphics' },
  { id: 'jpg', label: 'JPG', description: 'Smaller files, best for photos' },
  { id: 'webp', label: 'WebP', description: 'Smallest files, modern format' },
]

export const FILE_EXTENSIONS = { jpg: 'jpg', webp: 'webp', png: 'png' }

// Capture element as blob in the selected format.
// Uses toCanvas → canvas.toBlob for all formats to avoid the wasteful
// fetch(dataUrl) round-trip that the toJpeg/toPng → fetch pattern requires.
const MIME_TYPES = { jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png' }

// Legacy timestamp helper (YYMMdd-HHmmss) — no longer used for export filenames.
export function getTimestamp() {
  const now = new Date()
  const yy = String(now.getFullYear()).slice(2)
  const mm = String(now.getMonth() + 1).padStart(2, '0')
  const dd = String(now.getDate()).padStart(2, '0')
  const hh = String(now.getHours()).padStart(2, '0')
  const min = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  return `${yy}${mm}${dd}-${hh}${min}${ss}`
}

// Requirement: Shared export base name for PDF metadata and all download filenames
// Approach: YYMMDD - Platform-Subtype - sanitized_header_text (segments omitted when empty)
// Why: One human-readable pattern sorts chronologically and describes the design everywhere
// Alternatives:
//   - Timestamp + platform id + WxH: Rejected — opaque, duplicates metadata viewers already show
//   - PDF title only: Rejected — download names should match document title

const EXPORT_HEADER_MAX_LEN = 60
const STRUCTURED_HEADER_ELEMENTS = ['title', 'bodyHeading']

/** Local calendar date as YYMMDD (no separators). */
export function formatPdfExportDateYYMMDD(date = new Date()) {
  const yy = String(date.getFullYear()).slice(2)
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}${mm}${dd}`
}

/** Display name segment: trim, drop unsafe chars, collapse whitespace to single hyphens. */
export function hyphenateDisplayName(name) {
  return String(name || '')
    .trim()
    .replace(FILENAME_UNSAFE_CHARS, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * Platform segment for PDF title from flat platform row + group's format count.
 * Single-format groups use the platform name only; otherwise Platform-Subtype.
 */
export function buildPdfPlatformTitleSegment(platform, formatCountInGroup) {
  const platformName = platform.platformName || platform.name || ''
  const hyphenatedPlatform = hyphenateDisplayName(platformName)
  if (!hyphenatedPlatform) return ''
  if (formatCountInGroup <= 1) return hyphenatedPlatform
  const subtype = hyphenateDisplayName(platform.name)
  return subtype ? `${hyphenatedPlatform}-${subtype}` : hyphenatedPlatform
}

/** Strip lightweight markdown markers for header extraction from freeform blocks. */
function plainTextFromMarkdown(content) {
  return String(content || '')
    .replace(/^#+\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .trim()
}

/**
 * First-page header slug: lowercase, underscores for whitespace, letters/digits/underscore only, ~60 char cap.
 * Shared by PDF title metadata and export filenames.
 */
export function sanitizeExportHeaderSlug(raw) {
  const firstLine = plainTextFromMarkdown(raw).split(/\r?\n/)[0]?.trim() || ''
  if (!firstLine) return ''

  let slug = firstLine.toLowerCase().replace(/\s+/g, '_')
  slug = slug.replace(/[^\p{L}\p{N}_]+/gu, '')
  slug = slug.replace(/_+/g, '_').replace(/^_|_$/g, '')
  if (!slug) return ''

  if (slug.length > EXPORT_HEADER_MAX_LEN) {
    slug = slug.slice(0, EXPORT_HEADER_MAX_LEN).replace(/_+$/, '')
  }
  return slug
}

/** @deprecated Use sanitizeExportHeaderSlug */
export const sanitizePdfHeaderSlug = sanitizeExportHeaderSlug

function getStructuredHeaderRaw(textByCell, cellIndex) {
  const cellText = textByCell?.[cellIndex]
  if (!cellText) return ''
  for (const elementId of STRUCTURED_HEADER_ELEMENTS) {
    const content = cellText[elementId]?.content
    if (content && String(content).trim()) return String(content).trim()
  }
  return ''
}

function getFreeformHeaderRaw(freeformText, cellIndex) {
  const blocks = freeformText?.[cellIndex]
  if (!Array.isArray(blocks)) return ''
  for (const block of blocks) {
    if (block?.content && String(block.content).trim()) {
      return String(block.content).trim()
    }
  }
  return ''
}

/** First non-empty title/header on page 0 cells in layout order. */
export function extractFirstPageHeaderText(pageSlice) {
  if (!pageSlice) return ''
  const layout = pageSlice.layout || {}
  const cells = getCellInfo(layout)

  for (const { index } of cells) {
    let raw = ''
    if (pageSlice.textMode === 'freeform') {
      raw = getFreeformHeaderRaw(pageSlice.freeformText, index)
    } else {
      raw = getStructuredHeaderRaw(pageSlice.text, index)
    }
    const slug = sanitizeExportHeaderSlug(raw)
    if (slug) return slug
  }
  return ''
}

/**
 * Slice of page-specific design fields for PDF title (handles active page at top-level).
 */
export function getPageDesignSlice(adState, pageIndex = 0) {
  const activePage = adState.activePage ?? 0
  if (pageIndex === activePage) {
    return {
      textMode: adState.textMode,
      text: adState.text,
      freeformText: adState.freeformText,
      layout: adState.layout,
    }
  }
  const pageData = adState.pages?.[pageIndex]
  if (!pageData) {
    return {
      textMode: adState.textMode,
      text: {},
      freeformText: {},
      layout: adState.layout,
    }
  }
  return {
    textMode: pageData.textMode ?? adState.textMode,
    text: pageData.text ?? {},
    freeformText: pageData.freeformText ?? {},
    layout: pageData.layout ?? {},
  }
}

/** Base export name (date + platform + optional header). Used for PDF title and download filenames. */
export function buildExportBaseName({
  date = new Date(),
  platform,
  formatCountInGroup = 1,
  pageSlice,
}) {
  const segments = [formatPdfExportDateYYMMDD(date)]

  const platformSegment = buildPdfPlatformTitleSegment(platform, formatCountInGroup)
  if (platformSegment) segments.push(platformSegment)

  const headerSegment = extractFirstPageHeaderText(pageSlice)
  if (headerSegment) segments.push(headerSegment)

  return clampExportBaseName(segments.join(' - '))
}

/** Alias for buildExportBaseName — PDF document title metadata. */
export function buildPdfDocumentTitle(params) {
  return buildExportBaseName(params)
}

/** Multi-platform ZIP base: YYMMDD - multi - header_text */
export function buildMultiPlatformZipBaseName({ date = new Date(), pageSlice }) {
  const segments = [formatPdfExportDateYYMMDD(date), 'multi']
  const headerSegment = extractFirstPageHeaderText(pageSlice)
  if (headerSegment) segments.push(headerSegment)
  return clampExportBaseName(segments.join(' - '))
}

/**
 * Optional PDF Author/Creator from design's "Created by" field.
 * Empty/whitespace leaves metadata unset (no app or pdf-lib branding when combined with updateMetadata: false).
 */
export function applyPdfCreatorMetadata(pdfDoc, creatorName) {
  const trimmed = String(creatorName ?? '').trim()
  if (!trimmed) return
  pdfDoc.setAuthor(trimmed)
  pdfDoc.setCreator(trimmed)
}

/** Metadata title stem — matches download filename without extension (includes ` - pN` when set). */
export function buildExportMetadataTitle(baseName, { pageNumber } = {}) {
  let name = sanitizeExportFilename(baseName)
  if (pageNumber != null && pageNumber >= 1) {
    name = sanitizeExportFilename(`${name} - p${pageNumber}`)
  }
  return name
}

/** Full download filename from base + extension, optional multi-page suffix (` - p1`). */
export function buildExportFilename(baseName, extension, { pageNumber } = {}) {
  const ext = String(extension || 'png').replace(/^\./, '')
  let name = sanitizeExportFilename(baseName)
  if (pageNumber != null && pageNumber >= 1) {
    name = sanitizeExportFilename(`${name} - p${pageNumber}`)
  }
  return `${name}.${ext}`
}

// Wait for React re-render + browser paint to settle before canvas capture.
// Double-rAF ensures at least one paint cycle has occurred.
// Extra 100ms timeout ensures complex layouts with images/fonts are fully composited on slower devices.
export function waitForPaint() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 100)))
  })
}

// Temporarily hide canvas during export and restore after.
// Returns a restore function to call in finally blocks.
export function hideCanvas(element) {
  const originalOpacity = element.style.opacity
  element.style.opacity = '0'
  return () => { element.style.opacity = originalOpacity }
}

// Set canvas to full size for capture, returns restore function
export function setFullScale(element) {
  const originalTransform = element.style.transform
  element.style.transform = 'scale(1)'
  return () => { element.style.transform = originalTransform }
}

// Requirement: Pass active fonts (title + body IDs) so capture embeds them
// directly into the SVG via fontEmbedCSS, bypassing html-to-image's
// stylesheet walker (which fails on cross-origin Google Fonts CSS).
// fontIds default to [] for safety — empty CSS is harmless, just falls back.
export async function captureAsBlob(element, width, height, format, fontIds = []) {
  const fontEmbedCSS = await getEmbeddedFontCSS(fontIds, { onWarning: logFontWarning })
  const canvas = await toCanvas(element, {
    width,
    height,
    pixelRatio: 1,
    style: { opacity: '1', transform: 'scale(1)' },
    fontEmbedCSS,
  })
  const mime = MIME_TYPES[format] || 'image/png'
  // PNG is lossless (no quality param). WebP needs higher quality than JPG because
  // its lossy encoder handles smooth gradients differently — 0.95 can show subtle
  // blocking on vignettes that JPG doesn't at the same number.
  const quality = format === 'png' ? undefined : format === 'webp' ? 0.98 : 0.95
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('Canvas capture failed — image may be cross-origin')),
      mime,
      quality,
    )
  )
}

// Requirement: PDF export preserving full platform resolution for sharing/uploading.
// Approach: Capture at user-selected pixelRatio (1x/2x/3x), embed in PDF page at
//   platform pixel dimensions (1:1 px-to-pt). Image pixels exceed page points,
//   giving integer px/pt ratios (1:1 low, 2:1 standard, 3:1 high).
// Print exception: pixelRatio always 1 with 72/150 DPI-to-point conversion for
//   correct physical page size. Higher ratios would create non-integer scaling.
// History: (1) 72/96 conversion → 2.667:1 non-integer ratio, gradient banding.
//   (2) 1:1 mapping + page scaled with pixelRatio → all qualities identical on mobile.
//   (3) pxToPt=1 fixed page + variable pixelRatio → current approach.
// Alternatives:
//   - pixelRatio:1 for everything: Rejected — 72 DPI looks blurry on 2-3x screens.
//   - JPEG capture: Rejected — DCT 8x8 blocks cause banding on smooth gradients.
//     PNG is lossless and pdf-lib embeds via FlateDecode (no re-encoding).

export async function captureForPdf(element, width, height, pixelRatio = 2, fontIds = []) {
  const fontEmbedCSS = await getEmbeddedFontCSS(fontIds, { onWarning: logFontWarning })
  const canvas = await toCanvas(element, {
    width,
    height,
    pixelRatio,
    style: { opacity: '1', transform: 'scale(1)' },
    fontEmbedCSS,
  })
  // PNG: lossless capture — pdf-lib embeds directly with FlateDecode (no re-encoding).
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => b ? resolve(b) : reject(new Error('Canvas capture failed')),
      'image/png',
    )
  )
  return { data: new Uint8Array(await blob.arrayBuffer()), format: 'png' }
}
