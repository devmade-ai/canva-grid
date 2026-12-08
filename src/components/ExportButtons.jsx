import { useState, useCallback, useRef, useMemo, memo, useEffect } from 'react'
import { PDFDocument } from 'pdf-lib'
import JSZip from 'jszip'
import { saveAs } from 'file-saver'
import { platforms, categoryLabels, categoryOrder, platformsByCategory, findFormat, findPlatformGroup } from '../config/platforms'
import { debugLog } from '../utils/debugLog'
import { useToast } from './Toast'
import {
  waitForPaint,
  hideCanvas,
  setFullScale,
  captureAsBlob,
  captureForPdf,
  FORMAT_OPTIONS,
  FILE_EXTENSIONS,
  buildExportBaseName,
  buildExportFilename,
  buildExportMetadataTitle,
  buildMultiPlatformZipBaseName,
  getPageDesignSlice,
  applyPdfCreatorMetadata,
} from '../utils/exportHelpers'
import { embedExportImageMetadata } from '../utils/imageMetadata/lazy'
import { tagExportImageBlob } from '../utils/tagExportImageBlob'
import { measureExportCollapsedScrollerNeedPx } from '../utils/exportSheetSnap'
import ExportConfirmModal from './ExportConfirmModal'

const MULTI_ZIP_INNER_NOTE =
  'Files inside the ZIP keep automatic names for each platform size.'

export default memo(function ExportButtons({
  canvasRef,
  state,
  onPlatformChange,
  onExportFormatChange,
  onExportingChange,
  onCreatorNameChange,
  cancelExportRef,
  pageCount = 1,
  onSetActivePage,
  onMoreOptionsChange,
  onCollapsedContentHeightChange,
  /** When set with onMoreOptionsChange, MobileLayout owns more-options open state. */
  moreOptionsOpen,
  /** Short landscape export — one compact row (React-driven so rotation updates reliably). */
  compactLandscapeExport = false,
}) {
  const { addToast } = useToast()
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(null)
  // Requirement: Track which export operation is active so each button shows its own progress.
  // Approach: String state ('single' | 'allPages' | 'pdf' | 'multi') instead of shared boolean.
  // Alternatives:
  //   - Shared boolean: Rejected — PDF button couldn't show progress when multi-select panel was open.
  const [exportOp, setExportOp] = useState(null)
  const [showMultiSelect, setShowMultiSelect] = useState(false)
  const [selectedPlatforms, setSelectedPlatforms] = useState(() => new Set())
  // PDF quality maps to pixelRatio for capture. Print formats always use 1x regardless.
  const [pdfQuality, setPdfQuality] = useState('standard')
  const [showPdfQuality, setShowPdfQuality] = useState(false)
  const [internalMoreOpen, setInternalMoreOpen] = useState(false)
  const moreOptionsControlled = typeof moreOptionsOpen === 'boolean'
  const showMoreOptions = moreOptionsControlled ? moreOptionsOpen : internalMoreOpen
  const setShowMoreOptions = useCallback((next) => {
    const value = typeof next === 'function' ? next(showMoreOptions) : next
    if (moreOptionsControlled) {
      onMoreOptionsChange?.(value)
    } else {
      setInternalMoreOpen(value)
      onMoreOptionsChange?.(value)
    }
  }, [moreOptionsControlled, onMoreOptionsChange, showMoreOptions])
  const exportRootRef = useRef(null)
  const collapsedShortLandscapeMetricsRef = useRef(null)
  useEffect(() => {
    const el = exportRootRef.current
    if (!el || !onCollapsedContentHeightChange) return
    const mq = window.matchMedia('(orientation: landscape) and (max-height: 500px)')
    const report = () => {
      if (!mq.matches) {
        collapsedShortLandscapeMetricsRef.current = null
        return
      }
      const handle = document.querySelector('[data-sheet-handle]')
      const handlePx = handle?.offsetHeight ?? 0
      if (!showMoreOptions) {
        collapsedShortLandscapeMetricsRef.current = {
          exportScrollerNeedPx: measureExportCollapsedScrollerNeedPx(el, { moreOpen: false }),
          handlePx,
        }
      } else if (!collapsedShortLandscapeMetricsRef.current) {
        // Rotate-to-landscape while expanded: no collapsed observation yet.
        collapsedShortLandscapeMetricsRef.current = {
          exportScrollerNeedPx: measureExportCollapsedScrollerNeedPx(el, { moreOpen: true }),
          handlePx,
        }
      }
      if (collapsedShortLandscapeMetricsRef.current) {
        onCollapsedContentHeightChange(collapsedShortLandscapeMetricsRef.current)
      }
    }
    report()
    const ro = new ResizeObserver(() => requestAnimationFrame(report))
    ro.observe(el)
    mq.addEventListener('change', report)
    return () => {
      ro.disconnect()
      mq.removeEventListener('change', report)
    }
  }, [showMoreOptions, onCollapsedContentHeightChange, onMoreOptionsChange])
  // Requirement: Abort in-flight multi-page/PDF exports if component unmounts or user cancels.
  // Approach: Ref checked in the export loop between page captures.
  // The external cancelExportRef (from App) lets the overlay Cancel button abort exports too.
  const internalCancelRef = useRef(false)
  const cancelledRef = cancelExportRef || internalCancelRef
  // Requirement: Prevent concurrent exports that corrupt canvas state.
  // Approach: Ref-based mutex checked synchronously at handler entry, before any async work.
  // State-based `isExporting` is too slow (React batching delays the update), allowing
  // rapid clicks to fire two handlers before the disabled prop takes effect.
  const exportLockRef = useRef(false)
  const [exportConfirm, setExportConfirm] = useState(null)

  const exportFormat = state.exportFormat || 'png'
  const ext = FILE_EXTENSIONS[exportFormat] || 'png'

  const tagImageExportBlob = useCallback(async (blob, baseName, { pageNumber, exportDate = new Date(), creatorName } = {}) => {
    return tagExportImageBlob({
      embedExportImageMetadata,
      blob,
      exportFormat,
      metadata: {
        title: buildExportMetadataTitle(baseName, { pageNumber }),
        creatorName: creatorName ?? state.creatorName,
        createdAt: exportDate,
      },
    })
  }, [exportFormat, state.creatorName])
  const currentFormat = findFormat(state.platform)
  // Active title + body font IDs — passed to capture helpers so html-to-image
  // embeds them via fontEmbedCSS instead of trying to read cross-origin
  // Google Fonts stylesheets (which throws SecurityError on cssRules).
  // useMemo so the array reference is stable across renders, keeping the
  // export useCallbacks memoized when font selection hasn't changed.
  // Assumption: title + body are the only fonts that ever appear in the
  // canvas DOM. Verified: structured-text elements share the title/body
  // fallback chain; freeform blocks carry color/size/bold/italic but no
  // per-block font. If a future feature adds per-element font selection,
  // this derivation must collect those font IDs too — otherwise exports
  // will silently fall back to system fonts for the new selections.
  const activeFontIds = useMemo(
    () => [state.fonts?.title, state.fonts?.body].filter(Boolean),
    [state.fonts?.title, state.fonts?.body],
  )

  const togglePlatform = useCallback((platformId) => {
    setSelectedPlatforms((prev) => {
      const next = new Set(prev)
      if (next.has(platformId)) {
        next.delete(platformId)
      } else {
        next.add(platformId)
      }
      return next
    })
  }, [])

  const selectAll = useCallback(() => {
    setSelectedPlatforms(new Set(platforms.map((p) => p.id)))
  }, [])

  const selectNone = useCallback(() => {
    setSelectedPlatforms(new Set())
  }, [])

  // Requirement: Category header toggles selection (select all if any unselected, deselect all if all selected).
  // Approach: Check if all platforms in the category are already selected; if so, deselect them.
  // Alternatives:
  //   - Add-only: Rejected — users expect toggle behavior from a category header click.
  const selectCategory = useCallback((category) => {
    const catPlatforms = platforms.filter((p) => (p.category || 'other') === category)
    setSelectedPlatforms((prev) => {
      const next = new Set(prev)
      const allSelected = catPlatforms.every((p) => prev.has(p.id))
      if (allSelected) {
        catPlatforms.forEach((p) => next.delete(p.id))
      } else {
        catPlatforms.forEach((p) => next.add(p.id))
      }
      return next
    })
  }, [])

  const updateExporting = useCallback((value) => {
    setIsExporting(value)
    onExportingChange?.(value)
  }, [onExportingChange])

  const openExportConfirm = useCallback((kind) => {
    if (exportLockRef.current) return

    const pageSlice = getPageDesignSlice(state, 0)
    const platform = platforms.find((p) => p.id === state.platform)

    if (kind === 'multi') {
      if (selectedPlatforms.size === 0) {
        addToast('Select at least one platform to export.', { type: 'warning' })
        return
      }
    } else if (!platform) {
      return
    }

    if (kind === 'allPages' && pageCount <= 1) return

    const platformGroup = platform ? findPlatformGroup(platform.id) : null
    let defaultBaseName = ''
    let extension = ext
    let title = 'Download file'
    let innerFilesNote = ''

    switch (kind) {
      case 'single':
        defaultBaseName = buildExportBaseName({
          platform,
          formatCountInGroup: platformGroup.formats.length,
          pageSlice,
        })
        extension = ext
        title = 'Download image'
        break
      case 'allPages':
        defaultBaseName = buildExportBaseName({
          platform,
          formatCountInGroup: platformGroup.formats.length,
          pageSlice,
        })
        extension = 'zip'
        title = `Download ${pageCount} pages`
        break
      case 'pdf':
        defaultBaseName = buildExportBaseName({
          platform,
          formatCountInGroup: platformGroup.formats.length,
          pageSlice,
        })
        extension = 'pdf'
        title = 'Save PDF'
        break
      case 'multi':
        defaultBaseName = buildMultiPlatformZipBaseName({ pageSlice })
        extension = 'zip'
        title = 'Download platforms'
        innerFilesNote = MULTI_ZIP_INNER_NOTE
        break
      default:
        return
    }

    setExportConfirm({ kind, defaultBaseName, extension, title, innerFilesNote })
  }, [state, ext, pageCount, selectedPlatforms, addToast])

  // Requirement: Single-image download matching the multi-platform export reliability
  // Approach: Set transform AFTER React re-render settles
  // Alternatives:
  //   - Set transform before waiting: Rejected - React re-render from updateExporting()
  //     overwrites the manual transform back to scale(previewScale) during the wait
  const executeExportSingle = useCallback(async (baseName, creatorName) => {
    if (!canvasRef.current) {
      addToast('Could not find the design to export. Refresh and try again.', { type: 'error' })
      return
    }
    if (exportLockRef.current) {
      addToast('An export is already in progress.', { type: 'warning' })
      return
    }

    const platform = platforms.find((p) => p.id === state.platform)
    if (!platform) {
      addToast('Unknown export size. Pick a platform and try again.', { type: 'error' })
      return
    }

    exportLockRef.current = true
    updateExporting(true)
    setExportOp('single')
    debugLog('export', 'single-start', { platform: platform.id, format: exportFormat, width: platform.width, height: platform.height })
    const restoreOpacity = hideCanvas(canvasRef.current)

    try {
      await waitForPaint()

      const restoreTransform = setFullScale(canvasRef.current)
      await waitForPaint()

      let blob = await captureAsBlob(canvasRef.current, platform.width, platform.height, exportFormat, activeFontIds)
      restoreTransform()

      const pageNumber = pageCount > 1 ? state.activePage + 1 : undefined
      const exportDate = new Date()
      blob = await tagImageExportBlob(blob, baseName, { pageNumber, exportDate, creatorName })
      saveAs(blob, buildExportFilename(baseName, ext, { pageNumber }))
      debugLog('export', 'single-success', { platform: platform.id, sizeKB: Math.round(blob.size / 1024) })
      addToast('Download complete', { type: 'success' })
    } catch (error) {
      debugLog('export', 'single-error', { platform: platform.id, error: error.message }, 'error')
      addToast('Export failed. Please try again.', { type: 'error', duration: 5000 })
    } finally {
      restoreOpacity()
      updateExporting(false)
      setExportOp(null)
      exportLockRef.current = false
    }
  }, [canvasRef, state, exportFormat, ext, pageCount, updateExporting, addToast, activeFontIds, tagImageExportBlob])

  const executeExportAllPages = useCallback(async (baseName, creatorName) => {
    if (!canvasRef.current || pageCount <= 1 || exportLockRef.current) return

    exportLockRef.current = true
    updateExporting(true)
    setExportOp('allPages')
    cancelledRef.current = false
    const zip = new JSZip()
    const platform = platforms.find((p) => p.id === state.platform)
    if (!platform) { updateExporting(false); setExportOp(null); return }

    const originalActivePage = state.activePage
    const restoreOpacity = hideCanvas(canvasRef.current)
    debugLog('export', 'all-pages-start', { platform: platform.id, format: exportFormat, pageCount })

    const exportDate = new Date()

    try {
      for (let i = 0; i < pageCount; i++) {
        if (cancelledRef.current) break
        setExportProgress({ current: i + 1, total: pageCount, name: `Page ${i + 1}` })
        debugLog('export', 'all-pages-capture', { page: i + 1, total: pageCount })

        onSetActivePage(i)
        // Wait for React state update + re-render + paint to settle.
        // 300ms fixed delay replaced with double waitForPaint for reliability on slow devices.
        await waitForPaint()
        await waitForPaint()

        const restoreTransform = setFullScale(canvasRef.current)
        await waitForPaint()

        let blob = await captureAsBlob(canvasRef.current, platform.width, platform.height, exportFormat, activeFontIds)
        restoreTransform()

        blob = await tagImageExportBlob(blob, baseName, { pageNumber: i + 1, exportDate, creatorName })
        zip.file(buildExportFilename(baseName, ext, { pageNumber: i + 1 }), blob)
      }

      const content = await zip.generateAsync({ type: 'blob' })
      saveAs(content, buildExportFilename(baseName, 'zip'))
      debugLog('export', 'all-pages-success', { pageCount, sizeKB: Math.round(content.size / 1024) })
      addToast(`${pageCount} pages exported`, { type: 'success' })

      onSetActivePage(originalActivePage)
    } catch (error) {
      debugLog('export', 'all-pages-error', { error: error.message }, 'error')
      addToast('Export failed. Please try again.', { type: 'error', duration: 5000 })
      onSetActivePage(originalActivePage)
    } finally {
      restoreOpacity()
      updateExporting(false)
      setExportProgress(null)
      setExportOp(null)
      exportLockRef.current = false
    }
  }, [canvasRef, state, exportFormat, ext, pageCount, onSetActivePage, updateExporting, addToast, cancelledRef, activeFontIds, tagImageExportBlob])

  // Requirement: PDF export for LinkedIn carousel documents and general print-to-PDF
  // Approach: Capture pages as lossless PNG at pixelRatio:2 (digital) or 1 (print),
  //   build PDF with pdf-lib using 1:1 pixel-to-point mapping. No viewer resampling —
  //   smooth gradients preserved, and 2× capture gives sharp display on phone screens.
  // Why: Previous window.open + window.print approach failed on mobile:
  //   - Opened about:blank tab (popup handling differs on mobile)
  //   - Mobile browsers ignore @page size CSS, defaulting to A4/Letter (wrong dimensions)
  //   - Required user to navigate print dialog instead of direct download
  // Alternatives:
  //   - jsPDF: Replaced — suspected quality loss in addImage dimension scaling.
  //   - window.open + window.print: Rejected - broken on mobile (about:blank, wrong sizes)
  //   - Direct window.print() on app: Rejected - prints entire UI, not just canvas
  const executeExportPDF = useCallback(async (baseName, creatorName) => {
    if (!canvasRef.current || exportLockRef.current) return

    const platform = platforms.find((p) => p.id === state.platform)
    if (!platform) {
      addToast('Unknown export size. Pick a platform and try again.', { type: 'error' })
      return
    }

    exportLockRef.current = true
    updateExporting(true)
    setExportOp('pdf')
    cancelledRef.current = false
    const restoreOpacity = hideCanvas(canvasRef.current)

    const pageImages = []
    const originalActivePage = state.activePage
    const totalPages = pageCount > 1 ? pageCount : 1
    // Print always 1× (2× would create 4.17:1 non-integer ratio). Digital uses user selection.
    const isPrint = platform.category === 'print'
    const qualityToRatio = { low: 1, standard: 2, high: 3 }
    const pdfPixelRatio = isPrint ? 1 : (qualityToRatio[pdfQuality] || 2)
    debugLog('export', 'pdf-start', { platform: platform.id, quality: pdfQuality, pixelRatio: pdfPixelRatio, totalPages, isPrint })

    try {
      // Ensure all fonts are fully loaded before capture — prevents fallback font rendering
      await document.fonts.ready

      for (let i = 0; i < totalPages; i++) {
        if (cancelledRef.current) break
        if (totalPages > 1) {
          setExportProgress({ current: i + 1, total: totalPages, name: `Page ${i + 1}` })
          onSetActivePage(i)
          // Wait for React state update + re-render + paint to settle.
          // Double waitForPaint replaces fixed 300ms timeout for reliability on slow devices.
          await waitForPaint()
          await waitForPaint()
        } else {
          await waitForPaint()
        }

        const restoreTransform = setFullScale(canvasRef.current)
        await waitForPaint()

        const imageResult = await captureForPdf(canvasRef.current, platform.width, platform.height, pdfPixelRatio, activeFontIds)
        restoreTransform()
        pageImages.push(imageResult)
      }

      if (totalPages > 1) {
        onSetActivePage(originalActivePage)
      }

      // Diagnostic: download raw captured image for first page to compare vs PDF output.
      // Isolates whether quality loss is in capture or PDF embedding. DEV-only so the
      // block is stripped from prod builds (Vite inlines `import.meta.env.DEV` as false).
      if (import.meta.env.DEV && pageImages.length > 0) {
        const diagBlob = new Blob([pageImages[0].data], { type: 'image/png' })
        saveAs(diagBlob, `pdf-diagnostic-${platform.id}.png`)
      }

      // Digital: 1:1 px-to-pt preserves full platform resolution in the PDF.
      // Print: 72/150 DPI conversion for correct physical page size (A4=595×842pt).
      const pxToPt = isPrint ? 72 / 150 : 1
      const widthPt = platform.width * pxToPt
      const heightPt = platform.height * pxToPt

      // Requirement: Descriptive PDF title without app/pdf-lib branding in metadata
      // Approach: buildPdfDocumentTitle from export date, platform config, and page-0 header text;
      //   PDFDocument.create({ updateMetadata: false }) skips pdf-lib Creator/Producer defaults;
      //   setCreationDate/setModificationDate preserve useful timestamps without branding.
      const pdfDoc = await PDFDocument.create({ updateMetadata: false })
      const pdfNow = new Date()
      pdfDoc.setCreationDate(pdfNow)
      pdfDoc.setModificationDate(pdfNow)
      pdfDoc.setTitle(baseName)
      applyPdfCreatorMetadata(pdfDoc, creatorName)

      for (let i = 0; i < pageImages.length; i++) {
        const { data, format } = pageImages[i]
        // pdf-lib embedPng: embeds raw bytes with FlateDecode — no re-encoding.
        const image = format === 'png'
          ? await pdfDoc.embedPng(data)
          : await pdfDoc.embedJpg(data)

        const page = pdfDoc.addPage([widthPt, heightPt])
        page.drawImage(image, {
          x: 0,
          y: 0,
          width: widthPt,
          height: heightPt,
        })
      }

      const pdfBytes = await pdfDoc.save()
      saveAs(
        new Blob([pdfBytes], { type: 'application/pdf' }),
        buildExportFilename(baseName, 'pdf'),
      )
      debugLog('export', 'pdf-success', { platform: platform.id, pagePt: `${widthPt}x${heightPt}`, pixelRatio: pdfPixelRatio, sizeKB: Math.round(pdfBytes.length / 1024), totalPages })
      addToast('PDF saved', { type: 'success' })
    } catch (error) {
      debugLog('export', 'pdf-error', { platform: platform.id, error: error.message }, 'error')
      addToast('PDF export failed. Please try again.', { type: 'error', duration: 5000 })
      if (totalPages > 1) {
        onSetActivePage(originalActivePage)
      }
    } finally {
      restoreOpacity()
      updateExporting(false)
      setExportProgress(null)
      setExportOp(null)
      exportLockRef.current = false
    }
  }, [canvasRef, state, pageCount, onSetActivePage, updateExporting, pdfQuality, addToast, cancelledRef, activeFontIds])

  const executeExportMultiple = useCallback(async (zipBaseName, creatorName) => {
    if (!canvasRef.current || exportLockRef.current) return
    if (selectedPlatforms.size === 0) return

    exportLockRef.current = true
    updateExporting(true)
    setExportOp('multi')
    const zip = new JSZip()
    const originalPlatform = state.platform

    const platformsToExport = platforms.filter((p) => selectedPlatforms.has(p.id))
    const restoreOpacity = hideCanvas(canvasRef.current)
    debugLog('export', 'multi-start', { format: exportFormat, platformCount: platformsToExport.length })

    const pageSlice = getPageDesignSlice(state, 0)
    const exportDate = new Date()

    try {
      const failed = []
      for (let i = 0; i < platformsToExport.length; i++) {
        const platform = platformsToExport[i]
        setExportProgress({ current: i + 1, total: platformsToExport.length, name: platform.name })

        try {
          onPlatformChange(platform.id)
          await waitForPaint()

          const restoreTransform = setFullScale(canvasRef.current)
          await waitForPaint()

          let blob = await captureAsBlob(canvasRef.current, platform.width, platform.height, exportFormat, activeFontIds)
          restoreTransform()

          const platformGroup = findPlatformGroup(platform.id)
          const fileBaseName = buildExportBaseName({
            platform,
            formatCountInGroup: platformGroup.formats.length,
            pageSlice,
          })
          blob = await tagImageExportBlob(blob, fileBaseName, { exportDate, creatorName })
          zip.file(buildExportFilename(fileBaseName, ext), blob)
        } catch (err) {
          failed.push(platform.name)
          debugLog('export', 'multi-platform-fail', { platform: platform.id, error: err.message }, 'warn')
        }
      }

      const successCount = platformsToExport.length - failed.length
      if (successCount > 0) {
        const content = await zip.generateAsync({ type: 'blob' })
        saveAs(content, buildExportFilename(zipBaseName, 'zip'))
        debugLog('export', 'multi-success', { platformCount: successCount, failed: failed.length, sizeKB: Math.round(content.size / 1024) })
      }

      if (failed.length > 0) {
        addToast(`${successCount} exported, ${failed.length} failed: ${failed.join(', ')}`, { type: 'warning', duration: 5000 })
      } else {
        addToast(`${platformsToExport.length} platforms exported`, { type: 'success' })
      }

      onPlatformChange(originalPlatform)
      setShowMultiSelect(false)
    } catch (error) {
      debugLog('export', 'multi-error', { error: error.message }, 'error')
      addToast('Export failed. Please try again.', { type: 'error', duration: 5000 })
      onPlatformChange(originalPlatform)
    } finally {
      restoreOpacity()
      updateExporting(false)
      setExportProgress(null)
      setExportOp(null)
      exportLockRef.current = false
    }
  }, [canvasRef, state, exportFormat, ext, onPlatformChange, updateExporting, selectedPlatforms, addToast, activeFontIds, tagImageExportBlob])

  const handleExportConfirmed = useCallback(({ kind, baseName, creatorName }) => {
    setExportConfirm(null)

    const trimmedCreator = String(creatorName ?? '').trim()
    if (trimmedCreator !== String(state.creatorName ?? '').trim()) {
      onCreatorNameChange?.(trimmedCreator)
    }

    if (!kind) {
      addToast('Export could not start. Please try again.', { type: 'error' })
      return
    }

    switch (kind) {
      case 'single':
        executeExportSingle(baseName, trimmedCreator)
        break
      case 'allPages':
        executeExportAllPages(baseName, trimmedCreator)
        break
      case 'pdf':
        executeExportPDF(baseName, trimmedCreator)
        break
      case 'multi':
        executeExportMultiple(baseName, trimmedCreator)
        break
      default:
        break
    }
  }, [
    addToast,
    state.creatorName,
    onCreatorNameChange,
    executeExportSingle,
    executeExportAllPages,
    executeExportPDF,
    executeExportMultiple,
  ])

  const exportShortLandscapeFill = compactLandscapeExport
    ? showMoreOptions
      ? 'h-full min-h-0 flex-1 overflow-hidden'
      : 'shrink-0'
    : ''

  const moreToggleChevron = (
    <svg
      className={`w-4 h-4 transition-transform ${showMoreOptions ? 'rotate-180' : ''}`}
      fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
    </svg>
  )

  return (
    <div
      ref={exportRootRef}
      className={`export-buttons-root flex min-h-0 min-w-0 flex-col ${compactLandscapeExport ? 'gap-0' : 'gap-3'} ${exportShortLandscapeFill}`}
    >
      {/* Requirement: Short landscape collapsed = one ~56–64px row (+ handle); portrait stays stacked. */}
      <div className={`export-buttons-primary shrink-0 ${compactLandscapeExport ? 'space-y-0' : 'space-y-3'}`}>
        <div className={compactLandscapeExport ? 'hidden' : 'space-y-3'}>
          <div className="export-format-group space-y-1.5">
            <div className="export-format-header flex items-center justify-between">
              <span className="export-format-label text-xs font-medium text-base-content/70">
                File Format
              </span>
              {currentFormat.recommendedFormat && currentFormat.recommendedFormat !== exportFormat && (
                <button
                  type="button"
                  onClick={() => onExportFormatChange(currentFormat.recommendedFormat)}
                  className="export-recommended-hint btn btn-ghost btn-xs text-primary"
                >
                  Use recommended ({currentFormat.recommendedFormat.toUpperCase()})
                </button>
              )}
            </div>
            <div className="join w-full">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => onExportFormatChange(opt.id)}
                  title={opt.description}
                  className={`btn btn-xs flex-1 join-item ${exportFormat === opt.id ? 'btn-primary' : 'btn-ghost'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <button
            onClick={() => openExportConfirm('single')}
            disabled={isExporting}
            data-exporting={isExporting ? 'true' : 'false'}
            className="export-download-btn btn btn-primary w-full"
          >
            {exportOp === 'single' ? 'Exporting...' : `Download (.${ext})`}
          </button>
        </div>

        <div
          data-export-compact-primary
          className={
            compactLandscapeExport
              ? 'flex items-center gap-1 min-h-10 w-full min-w-0'
              : 'hidden'
          }
        >
          <div className="join min-w-0 flex-1 shrink">
            {FORMAT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onExportFormatChange(opt.id)}
                title={opt.description}
                aria-label={`Select ${opt.label} format`}
                data-testid={`export-format-${opt.id}`}
                className={`btn btn-xs join-item min-h-11 min-w-11 flex-1 px-1 ${
                  exportFormat === opt.id ? 'btn-primary' : 'btn-ghost'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {currentFormat.recommendedFormat && currentFormat.recommendedFormat !== exportFormat && (
            <button
              type="button"
              onClick={() => onExportFormatChange(currentFormat.recommendedFormat)}
              aria-label={`Use recommended ${currentFormat.recommendedFormat.toUpperCase()} format`}
              className="btn btn-ghost btn-xs min-h-10 shrink-0 px-1.5 text-primary"
            >
              Use {currentFormat.recommendedFormat.toUpperCase()}
            </button>
          )}
          <button
            onClick={() => openExportConfirm('single')}
            disabled={isExporting}
            data-exporting={isExporting ? 'true' : 'false'}
            className="export-download-btn btn btn-primary btn-sm min-h-10 shrink-0 px-2"
            aria-label={`Download .${ext} file`}
          >
            {exportOp === 'single' ? 'Exporting...' : 'Download'}
          </button>
          <button
            type="button"
            onClick={() => setShowMoreOptions(!showMoreOptions)}
            className="export-more-toggle btn btn-ghost btn-square min-h-10 min-w-10 shrink-0"
            aria-expanded={showMoreOptions}
            aria-label={showMoreOptions ? 'Fewer options' : 'More export options'}
          >
            {moreToggleChevron}
          </button>
        </div>
      </div>

      <div
        data-export-secondary
        className={`export-buttons-secondary min-h-0 space-y-3 border-t border-base-200 pt-2 ${
          compactLandscapeExport ? 'min-w-0 pb-1' : ''
        } ${
          compactLandscapeExport
            ? showMoreOptions
              ? 'flex flex-1 flex-col overflow-y-auto overscroll-contain'
              : 'hidden'
            : ''
        }`}
      >
      <button
        type="button"
        onClick={() => setShowMoreOptions(!showMoreOptions)}
        className={`export-more-toggle btn btn-ghost btn-xs w-full min-h-11 gap-1.5 ${compactLandscapeExport ? 'hidden' : ''}`}
      >
        <span>{showMoreOptions ? 'Fewer options' : 'More export options'}</span>
        {moreToggleChevron}
      </button>

      {showMoreOptions && (
        <div className="space-y-2 pt-1 border-t border-base-200">
          {/* Download all pages as ZIP */}
          {pageCount > 1 && (
            <button
              onClick={() => openExportConfirm('allPages')}
              disabled={isExporting}
              className="btn btn-ghost btn-sm w-full text-success"
            >
              {exportOp === 'allPages' && exportProgress
                ? `Exporting Page ${exportProgress.current}/${exportProgress.total}...`
                : `All ${pageCount} Pages (ZIP)`}
            </button>
          )}

          {/* PDF export with inline quality selector */}
          <div className="space-y-1.5">
            <div className="join flex w-full">
              <button
                onClick={() => openExportConfirm('pdf')}
                disabled={isExporting}
                className="btn btn-ghost btn-sm join-item min-h-11 flex-1 text-warning"
              >
                {exportOp === 'pdf' && exportProgress
                  ? `Preparing Page ${exportProgress.current}/${exportProgress.total}...`
                  : pageCount > 1
                    ? `${pageCount} Pages as PDF`
                    : 'Save as PDF'}
              </button>
              <button
                type="button"
                onClick={() => setShowPdfQuality(!showPdfQuality)}
                disabled={isExporting}
                className="export-pdf-quality-toggle btn btn-ghost btn-sm join-item btn-square min-h-11 min-w-11 shrink-0 text-warning"
                aria-expanded={showPdfQuality}
                aria-label={showPdfQuality ? 'Hide PDF quality options' : 'Show PDF quality options'}
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className={`transition-transform ${showPdfQuality ? 'rotate-180' : ''}`} aria-hidden="true">
                  <path d="M3 5L6 8L9 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            {showPdfQuality && (
              <div className="p-2 bg-base-200 rounded-lg border border-base-300">
                <span className="text-xs text-base-content/70 block mb-1.5">PDF Quality</span>
                <div className="flex gap-1">
                  {[
                    { id: 'low', label: 'Low', desc: '1x' },
                    { id: 'standard', label: 'Standard', desc: '2x' },
                    { id: 'high', label: 'High', desc: '3x' },
                  ].map((q) => (
                    <button
                      key={q.id}
                      onClick={() => { setPdfQuality(q.id); setShowPdfQuality(false) }}
                      className={`btn btn-xs flex-1 ${
                        pdfQuality === q.id ? 'btn-warning' : 'btn-ghost'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Multi-platform export */}
          <button
            onClick={() => setShowMultiSelect(!showMultiSelect)}
            disabled={isExporting}
            className="btn btn-ghost btn-sm w-full text-primary"
          >
            {showMultiSelect ? 'Hide Platforms' : 'Multiple Platforms (ZIP)'}
          </button>

          {/* Multi-select platform UI */}
          {showMultiSelect && (
            <div className="space-y-3 p-3 bg-base-200 rounded-lg border border-base-300">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-base-content/70">
                  {selectedPlatforms.size} of {platforms.length} selected
                </span>
                <div className="flex gap-2">
                  <button onClick={selectAll} className="btn btn-ghost btn-xs text-primary">Select All</button>
                  <button onClick={selectNone} className="btn btn-ghost btn-xs">Clear</button>
                </div>
              </div>

              <div className="space-y-2 max-h-48 overflow-y-auto">
                {categoryOrder.map((category) => {
                  const catPlatforms = platformsByCategory[category]
                  if (!catPlatforms || catPlatforms.length === 0) return null
                  const allSelected = catPlatforms.every((p) => selectedPlatforms.has(p.id))
                  const someSelected = catPlatforms.some((p) => selectedPlatforms.has(p.id))

                  return (
                    <div key={category} className="space-y-1">
                      <button
                        onClick={() => selectCategory(category)}
                        className="btn btn-ghost btn-xs text-base-content/50 uppercase tracking-wide"
                      >
                        {categoryLabels[category] || category}
                        {someSelected && !allSelected && <span className="ml-1 text-primary">+</span>}
                      </button>
                      <div className="flex flex-wrap gap-1">
                        {catPlatforms.map((p) => (
                          <button
                            key={p.id}
                            onClick={() => togglePlatform(p.id)}
                            title={`${p.width} × ${p.height}`}
                            className={`btn btn-xs ${
                              selectedPlatforms.has(p.id) ? 'btn-primary' : 'btn-outline'
                            }`}
                          >
                            {p.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>

              <button
                onClick={() => openExportConfirm('multi')}
                disabled={isExporting || selectedPlatforms.size === 0}
                className="btn btn-primary btn-sm w-full"
              >
                {exportOp === 'multi' && exportProgress
                  ? `Exporting ${exportProgress.current}/${exportProgress.total}...`
                  : `Export ${selectedPlatforms.size} Platform${selectedPlatforms.size !== 1 ? 's' : ''}`}
              </button>
            </div>
          )}
        </div>
      )}

      {exportProgress && (
        <div className="space-y-2">
          <progress
            className="progress progress-primary w-full"
            value={exportProgress.current}
            max={exportProgress.total}
          />
          <p className="text-sm text-center text-base-content/60">
            Processing: {exportProgress.name}
          </p>
        </div>
      )}
      </div>

      <ExportConfirmModal
        isOpen={exportConfirm != null}
        onClose={() => setExportConfirm(null)}
        onConfirm={(payload) =>
          handleExportConfirmed({
            ...payload,
            kind: payload.kind ?? exportConfirm?.kind,
          })
        }
        defaultBaseName={exportConfirm?.defaultBaseName ?? ''}
        extension={exportConfirm?.extension ?? ext}
        creatorName={state.creatorName ?? ''}
        exportKind={exportConfirm?.kind}
        title={exportConfirm?.title ?? 'Download file'}
        innerFilesNote={exportConfirm?.innerFilesNote ?? ''}
      />
    </div>
  )
})
