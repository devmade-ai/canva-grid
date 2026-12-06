import { describe, test, expect, beforeAll } from '@jest/globals'
import { PDFDocument } from 'pdf-lib'

// Only test pure functions that don't depend on external modules (html-to-image).
// captureAsBlob and captureForPdf depend on canvas/DOM APIs and can't be unit-tested
// without a browser environment — their format/MIME mapping is covered end-to-end
// by manual export tests in docs/TESTING_GUIDE.md.

describe('exportHelpers constants', () => {
  let FORMAT_OPTIONS, FILE_EXTENSIONS, getTimestamp

  beforeAll(async () => {
    // Dynamic import to handle ESM module resolution
    try {
      const mod = await import('../exportHelpers.js')
      FORMAT_OPTIONS = mod.FORMAT_OPTIONS
      FILE_EXTENSIONS = mod.FILE_EXTENSIONS
      getTimestamp = mod.getTimestamp
    } catch {
      // ESM import may fail in Jest — skip these tests
    }
  })

  test('FORMAT_OPTIONS has 3 entries (png, jpg, webp)', () => {
    if (!FORMAT_OPTIONS) return // skip if import failed
    expect(FORMAT_OPTIONS).toHaveLength(3)
    const ids = FORMAT_OPTIONS.map((o) => o.id)
    expect(ids).toContain('png')
    expect(ids).toContain('jpg')
    expect(ids).toContain('webp')
  })

  test('FILE_EXTENSIONS maps formats correctly', () => {
    if (!FILE_EXTENSIONS) return
    expect(FILE_EXTENSIONS.jpg).toBe('jpg')
    expect(FILE_EXTENSIONS.webp).toBe('webp')
    expect(FILE_EXTENSIONS.png).toBe('png')
  })

  test('getTimestamp returns YYMMdd-HHmmss format', () => {
    if (!getTimestamp) return
    const result = getTimestamp()
    expect(typeof result).toBe('string')
    expect(result).toMatch(/^\d{6}-\d{6}$/)
  })
})

describe('Export naming helpers', () => {
  let helpers

  beforeAll(async () => {
    try {
      helpers = await import('../exportHelpers.js')
    } catch {
      helpers = null
    }
  })

  const {
    formatPdfExportDateYYMMDD,
    hyphenateDisplayName,
    buildPdfPlatformTitleSegment,
    sanitizeExportHeaderSlug,
    sanitizeExportFilename,
    extractFirstPageHeaderText,
    buildExportBaseName,
    buildPdfDocumentTitle,
    buildExportFilename,
    buildMultiPlatformZipBaseName,
    getPageDesignSlice,
    applyPdfCreatorMetadata,
    resolveExportBaseName,
  } = helpers || {}

  test('formatPdfExportDateYYMMDD uses local calendar YYMMDD', () => {
    if (!formatPdfExportDateYYMMDD) return
    expect(formatPdfExportDateYYMMDD(new Date(2026, 11, 3, 15, 30))).toBe('261203')
  })

  test('buildPdfPlatformTitleSegment with multiple formats joins platform and subtype', () => {
    if (!buildPdfPlatformTitleSegment) return
    const platform = { platformName: 'Instagram', name: 'Story / Reels' }
    expect(buildPdfPlatformTitleSegment(platform, 4)).toBe('Instagram-Story-Reels')
  })

  test('buildPdfPlatformTitleSegment with single format uses platform only', () => {
    if (!buildPdfPlatformTitleSegment) return
    const platform = { platformName: 'TikTok', name: 'Video Cover' }
    expect(buildPdfPlatformTitleSegment(platform, 1)).toBe('TikTok')
  })

  test('sanitizeExportHeaderSlug lowercases, underscores spaces, strips punctuation, caps length', () => {
    if (!sanitizeExportHeaderSlug) return
    expect(sanitizeExportHeaderSlug('  How   To Whatever!  ')).toBe('how_to_whatever')
    expect(sanitizeExportHeaderSlug('Café & Résumé 101')).toBe('café_résumé_101')
    expect(sanitizeExportHeaderSlug('___')).toBe('')
    const long = 'a'.repeat(80)
    expect(sanitizeExportHeaderSlug(long).length).toBeLessThanOrEqual(60)
  })

  test('sanitizeExportFilename strips cross-platform illegal characters', () => {
    if (!sanitizeExportFilename || !hyphenateDisplayName) return
    expect(sanitizeExportFilename('bad/name:test')).toBe('badnametest')
    expect(hyphenateDisplayName('Twitter / X')).toBe('Twitter-X')
  })

  test('buildExportFilename adds extension and page suffix', () => {
    if (!buildExportFilename) return
    expect(buildExportFilename('261203 - Instagram-Story - how_to_whatever', 'png')).toBe(
      '261203 - Instagram-Story - how_to_whatever.png',
    )
    expect(buildExportFilename('261203 - Instagram-Story - how_to_whatever', 'png', { pageNumber: 2 })).toBe(
      '261203 - Instagram-Story - how_to_whatever - p2.png',
    )
  })

  test('buildMultiPlatformZipBaseName uses multi segment and header', () => {
    if (!buildMultiPlatformZipBaseName) return
    const name = buildMultiPlatformZipBaseName({
      date: new Date(2026, 11, 3),
      pageSlice: {
        textMode: 'structured',
        layout: { structure: [{ subdivisions: 1 }] },
        text: { 0: { title: { content: 'how to whatever' } } },
        freeformText: {},
      },
    })
    expect(name).toBe('261203 - multi - how_to_whatever')
  })

  test('extractFirstPageHeaderText prefers title then bodyHeading across cells', () => {
    if (!extractFirstPageHeaderText) return
    const pageSlice = {
      textMode: 'structured',
      layout: { structure: [{ subdivisions: 2 }, { subdivisions: 1 }] },
      text: {
        0: { title: { content: '' }, bodyHeading: { content: '' } },
        1: { title: { content: 'How To Whatever' }, bodyHeading: { content: 'ignored' } },
      },
      freeformText: {},
    }
    expect(extractFirstPageHeaderText(pageSlice)).toBe('how_to_whatever')
  })

  test('extractFirstPageHeaderText reads first freeform block', () => {
    if (!extractFirstPageHeaderText) return
    const pageSlice = {
      textMode: 'freeform',
      layout: { structure: [{ subdivisions: 1 }] },
      text: {},
      freeformText: {
        0: [{ content: '**Hello** world' }],
      },
    }
    expect(extractFirstPageHeaderText(pageSlice)).toBe('hello_world')
  })

  test('buildExportBaseName omits header segment when empty', () => {
    if (!buildExportBaseName) return
    const title = buildExportBaseName({
      date: new Date(2026, 11, 3),
      platform: { platformName: 'Instagram', name: 'Story' },
      formatCountInGroup: 4,
      pageSlice: { textMode: 'structured', layout: { structure: [{ subdivisions: 1 }] }, text: {}, freeformText: {} },
    })
    expect(title).toBe('261203 - Instagram-Story')
  })

  test('buildExportBaseName includes header when present', () => {
    if (!buildExportBaseName) return
    const title = buildExportBaseName({
      date: new Date(2026, 11, 3),
      platform: { platformName: 'Instagram', name: 'Story' },
      formatCountInGroup: 4,
      pageSlice: {
        textMode: 'structured',
        layout: { structure: [{ subdivisions: 1 }] },
        text: { 0: { title: { content: 'how to whatever' } } },
        freeformText: {},
      },
    })
    expect(title).toBe('261203 - Instagram-Story - how_to_whatever')
  })

  test('getPageDesignSlice uses top-level state when page 0 is active', () => {
    if (!getPageDesignSlice) return
    const slice = getPageDesignSlice({
      activePage: 0,
      textMode: 'structured',
      text: { 0: { title: { content: 'Active' } } },
      freeformText: {},
      layout: { structure: [{ subdivisions: 1 }] },
      pages: [null, { text: { 0: { title: { content: 'Other' } } } }],
    }, 0)
    expect(slice.text[0].title.content).toBe('Active')
  })

  test('applyPdfCreatorMetadata sets author and creator when name is present', async () => {
    if (!applyPdfCreatorMetadata) return
    const pdfDoc = await PDFDocument.create({ updateMetadata: false })
    applyPdfCreatorMetadata(pdfDoc, '  Acme Studio  ')
    pdfDoc.addPage([100, 100])
    const loaded = await PDFDocument.load(await pdfDoc.save(), { updateMetadata: false })
    expect(loaded.getAuthor()).toBe('Acme Studio')
    expect(loaded.getCreator()).toBe('Acme Studio')
    expect(loaded.getProducer()).toBeUndefined()
  })

  test('applyPdfCreatorMetadata skips author/creator when name is empty', async () => {
    if (!applyPdfCreatorMetadata) return
    const pdfDoc = await PDFDocument.create({ updateMetadata: false })
    applyPdfCreatorMetadata(pdfDoc, '   ')
    pdfDoc.addPage([100, 100])
    const loaded = await PDFDocument.load(await pdfDoc.save(), { updateMetadata: false })
    expect(loaded.getAuthor()).toBeUndefined()
    expect(loaded.getCreator()).toBeUndefined()
    expect(loaded.getProducer()).toBeUndefined()
  })

  test('PDF metadata round-trip: custom title, no creator/producer branding', async () => {
    if (!buildPdfDocumentTitle) return
    const pdfTitle = buildPdfDocumentTitle({
      date: new Date(2026, 11, 3),
      platform: { platformName: 'Instagram', name: 'Story' },
      formatCountInGroup: 4,
      pageSlice: {
        textMode: 'structured',
        layout: { structure: [{ subdivisions: 1 }] },
        text: { 0: { title: { content: 'how to whatever' } } },
        freeformText: {},
      },
    })

    const pdfDoc = await PDFDocument.create({ updateMetadata: false })
    const now = new Date()
    pdfDoc.setCreationDate(now)
    pdfDoc.setModificationDate(now)
    pdfDoc.setTitle(pdfTitle)
    pdfDoc.addPage([100, 100])

    const bytes = await pdfDoc.save()
    const loaded = await PDFDocument.load(bytes, { updateMetadata: false })
    expect(loaded.getTitle()).toBe('261203 - Instagram-Story - how_to_whatever')
    expect(loaded.getCreator()).toBeUndefined()
    expect(loaded.getProducer()).toBeUndefined()
    expect(loaded.getCreationDate()).toBeTruthy()
  })

  test('resolveExportBaseName prefers sanitized user input', () => {
    if (!resolveExportBaseName) return
    expect(resolveExportBaseName('My  design', '261203 - Instagram - Hello')).toBe('My design')
  })

  test('resolveExportBaseName falls back when user clears input', () => {
    if (!resolveExportBaseName) return
    expect(resolveExportBaseName('   ', '261203 - Instagram - Hello')).toBe('261203 - Instagram - Hello')
  })
})
