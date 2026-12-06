// Requirement: Confirm every download with editable filename and optional "Created by"
// Approach: DaisyUI modal + useDialogSync (same as SaveLoadModal); form submit on Enter
// Alternatives:
//   - Inline confirm in ExportButtons: Rejected — user asked for modal pattern + focus restore

import { useState, useEffect, useRef, useCallback } from 'react'
import { useDialogSync } from '../hooks/useDialogSync'
import { clampCreatorNameInput } from '../utils/designStateMerge'
import { resolveExportBaseName } from '../utils/exportFilenameUtils'
import './ExportConfirmModal.css'

export default function ExportConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  defaultBaseName,
  extension,
  creatorName = '',
  exportKind,
  title = 'Download file',
  innerFilesNote = '',
}) {
  const dialogRef = useRef(null)
  const modalBoxRef = useRef(null)
  const fileNameInputRef = useRef(null)
  const [fileName, setFileName] = useState('')
  const [createdBy, setCreatedBy] = useState('')

  const resetFields = useCallback(() => {
    setFileName(defaultBaseName ?? '')
    setCreatedBy(creatorName ?? '')
  }, [defaultBaseName, creatorName])

  const { handleBackdropClick, requestClose } = useDialogSync(dialogRef, isOpen, onClose, resetFields, {
    trapRootRef: modalBoxRef,
  })

  useEffect(() => {
    if (!isOpen) return
    const raf = requestAnimationFrame(() => {
      const el = fileNameInputRef.current
      if (!el) return
      el.focus()
      el.select()
    })
    return () => cancelAnimationFrame(raf)
  }, [isOpen, defaultBaseName])

  const handleSubmit = (e) => {
    e.preventDefault()
    const resolvedBase = resolveExportBaseName(fileName, defaultBaseName)
    onConfirm({
      kind: exportKind,
      baseName: resolvedBase,
      creatorName: clampCreatorNameInput(createdBy).trim(),
    })
    // Parent clears exportConfirm → useDialogSync closes the dialog (focus returns via close event).
  }

  const extLabel = String(extension || 'png').replace(/^\./, '')

  return (
    <dialog
      ref={dialogRef}
      className="export-confirm-modal modal modal-bottom sm:modal-middle"
      onClick={handleBackdropClick}
      aria-labelledby="export-confirm-title"
      data-testid="export-confirm-dialog"
    >
      <div
        ref={modalBoxRef}
        className="modal-box flex flex-col max-h-[min(85dvh,calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-0.5rem))] min-w-0 p-4 sm:p-6"
      >
        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 gap-4">
          <h3 id="export-confirm-title" className="text-lg font-semibold text-base-content shrink-0">
            {title}
          </h3>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pr-0.5">
          <div className="space-y-2">
            <label htmlFor="export-confirm-filename" className="block text-xs font-medium text-base-content/70">
              File name
            </label>
            <div className="join w-full">
              <input
                ref={fileNameInputRef}
                id="export-confirm-filename"
                data-testid="export-confirm-filename"
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="input input-bordered input-sm join-item flex-1 min-w-0 text-base"
                autoComplete="off"
                enterKeyHint="done"
              />
              <span className="join-item btn btn-sm btn-disabled no-animation pointer-events-none border-base-300">
                .{extLabel}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="export-confirm-creator" className="block text-xs font-medium text-base-content/70">
              Created by
            </label>
            <input
              id="export-confirm-creator"
              data-testid="export-confirm-creator"
              type="text"
              value={createdBy}
              onChange={(e) => setCreatedBy(clampCreatorNameInput(e.target.value))}
              placeholder="Optional"
              maxLength={100}
              className="input input-bordered input-sm w-full text-base"
              autoComplete="name"
            />
          </div>

          {innerFilesNote ? (
            <p className="text-xs text-base-content/60 leading-snug">{innerFilesNote}</p>
          ) : null}
          </div>

          <div
            className="modal-action sticky bottom-0 z-10 mt-0 pt-3 shrink-0 border-t border-base-300 sm:justify-end gap-2 bg-base-100 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-0"
          >
            <button type="button" className="btn btn-ghost min-h-11" onClick={requestClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary min-h-11">
              Download
            </button>
          </div>
        </form>
      </div>
    </dialog>
  )
}