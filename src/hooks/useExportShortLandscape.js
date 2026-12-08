import { useState, useEffect } from 'react'

const SHORT_LANDSCAPE_MQ = '(orientation: landscape) and (max-height: 500px)'

// Requirement: Short-landscape export layout must update on rotation (not one-shot matchMedia).
// Approach: matchMedia + resize/orientation listeners (same pattern as useIsMobile).
// Alternatives:
//   - Inline matchMedia in render: Rejected — no re-render when only orientation changes in some hosts.
export function useExportShortLandscape() {
  const [isExportShortLandscape, setIsExportShortLandscape] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(SHORT_LANDSCAPE_MQ).matches,
  )

  useEffect(() => {
    const mq = window.matchMedia(SHORT_LANDSCAPE_MQ)
    const sync = () => {
      const byMq = mq.matches
      const bySize =
        window.innerWidth > window.innerHeight && window.innerHeight <= 500
      setIsExportShortLandscape(byMq || bySize)
    }
    sync()
    mq.addEventListener('change', sync)
    window.addEventListener('resize', sync)
    window.addEventListener('orientationchange', sync)
    return () => {
      mq.removeEventListener('change', sync)
      window.removeEventListener('resize', sync)
      window.removeEventListener('orientationchange', sync)
    }
  }, [])

  return isExportShortLandscape
}