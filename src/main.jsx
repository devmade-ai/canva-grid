import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Buffer } from 'buffer'
import './index.css'

// Requirement: Lazy embed chunk (node-webpmux) needs Buffer in production vendor splits.
// Approach: Set global before any dynamic import of imageMetadata/embed.js.
if (typeof globalThis.Buffer === 'undefined') {
  globalThis.Buffer = Buffer
}
import App from './App.jsx'
import { mountDebugPill } from './components/DebugPill.jsx'
import { cleanupOldCaches } from './utils/pwaCleanup'
import { attachAppHeight } from './utils/appHeight.js'

attachAppHeight()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Clear the pre-React loading timeout now that the framework has mounted
if (window.__debugClearLoadTimer) window.__debugClearLoadTimer()

// Mount debug pill in a separate React root so it survives App crashes.
// Off unless the URL has ?dbg=1 (embed mode still skips it).
mountDebugPill()

// Drop pre-rename SW runtime caches (google-fonts-cache → -v2, etc.).
// Fire-and-forget; idempotent.
cleanupOldCaches()
