// Requirement: Embed metadata on image exports; never block download on embed failure; log loudly in prod.
// Approach: Thin wrapper around lazy embed module for ExportButtons + unit tests on failure logging.
// Alternatives:
//   - Inline try/catch only in ExportButtons: Rejected — review wants regression test on console.error

import { debugLog } from './debugLog'

export async function tagExportImageBlob({
  embedExportImageMetadata,
  blob,
  exportFormat,
  metadata,
}) {
  try {
    return await embedExportImageMetadata(blob, exportFormat, metadata)
  } catch (metaError) {
    const message = metaError instanceof Error ? metaError.message : String(metaError)
    console.error('[canva-grid] Image metadata embed failed:', metaError)
    debugLog('export', 'metadata-embed-failed', { error: message }, 'warn')
    return blob
  }
}