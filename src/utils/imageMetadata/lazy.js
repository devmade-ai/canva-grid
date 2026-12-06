// Requirement: Keep image metadata libraries out of the initial app bundle
// Approach: Dynamic import resolved to vendor-image-metadata chunk (see vite.config.js manualChunks)

let embedModulePromise

export function embedExportImageMetadata(blob, format, metadata) {
  if (!embedModulePromise) {
    embedModulePromise = import('./embed.js')
  }
  return embedModulePromise.then((mod) => mod.embedExportImageMetadata(blob, format, metadata))
}