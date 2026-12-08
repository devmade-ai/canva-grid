import { useState, useEffect } from 'react'

function readExportShortLandscape() {
  if (typeof window === 'undefined') return false
  return window.innerWidth > window.innerHeight && window.innerHeight <= 500
}

// Requirement: Short-landscape export layout must update on rotation (not one-shot matchMedia).
// Approach: Viewport width/height listeners — matches export-short-landscape CSS intent in Playwright rotates.
// Alternatives:
//   - matchMedia(orientation) alone: Rejected — stayed portrait after setViewportSize in e2e rotate tests.
export function useExportShortLandscape() {
  const [isExportShortLandscape, setIsExportShortLandscape] = useState(readExportShortLandscape)

  useEffect(() => {
    const sync = () => setIsExportShortLandscape(readExportShortLandscape())
    sync()
    window.addEventListener('resize', sync)
    window.addEventListener('orientationchange', sync)
    return () => {
      window.removeEventListener('resize', sync)
      window.removeEventListener('orientationchange', sync)
    }
  }, [])

  return isExportShortLandscape
}