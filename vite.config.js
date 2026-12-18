import { createHash } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import { SEO_LANDING_HTML } from './src/seo/landingContent'

// Requirement: PWA icon cache busting across HTTP, CDN, Workbox precache, and
// Chrome WebAPK layers. Stable filenames (`pwa-192x192.png`, `apple-touch-icon.png`,
// `favicon.png`, `icon.svg`) are keyed by URL — every layer caches the old icon
// for weeks after a deploy until the URL changes.
// Approach: Append `?v=<sha256-prefix>` to every icon URL (manifest + index.html).
// Hash-derived, so URL only bumps when icon bytes change (prevents spurious
// WebAPK regens). Workbox is told to strip the `v` param on precache lookup so
// precache matching still works.
// Pattern: gp-props/docs/implementations/PWA_ICON_CACHE_BUST.md.
// Alternatives:
//   - Content-hashed filenames: Rejected — requires custom prebuild rename +
//     stale-file cleanup; most PWA plugins don't participate in the asset graph.
//   - Timestamp versioning: Rejected — bumps on every deploy, forces WebAPK
//     regen even when icons are unchanged (costs bandwidth on Android).
const __dirname = dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = resolve(__dirname, 'public')

function iconVersion(relPath) {
  const full = resolve(PUBLIC_DIR, relPath)
  if (!existsSync(full)) {
    // Warn-not-throw — first-time clones legitimately have no icons before
    // the prebuild generate-icons step runs.
    console.warn(`[iconVersion] missing icon at ${full} — using '0' as version.`)
    return '0'
  }
  return createHash('sha256').update(readFileSync(full)).digest('hex').slice(0, 8)
}

const ICON_PATHS = [
  'apple-touch-icon.png',
  'favicon.png',
  'icon.svg',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'pwa-maskable-1024.png',
]

const ICON_VERSIONS = Object.fromEntries(ICON_PATHS.map((p) => [p, iconVersion(p)]))
const versioned = (relPath) => `${relPath}?v=${ICON_VERSIONS[relPath]}`

// Rewrites the four icon <link> tags in index.html to carry ?v=<hash>.
// Throws on missing literals so a tag-formatting change can't silently ship
// un-versioned URLs.
function iconCacheBustHtml() {
  const REPLACEMENTS = [
    { from: 'href="/apple-touch-icon.png"',
      to: () => `href="/${versioned('apple-touch-icon.png')}"` },
    { from: 'href="/icon.svg"',
      to: () => `href="/${versioned('icon.svg')}"` },
    { from: 'href="/favicon.png"',
      to: () => `href="/${versioned('favicon.png')}"` },
    { from: 'href="/pwa-192x192.png"',
      to: () => `href="/${versioned('pwa-192x192.png')}"` },
  ]

  return {
    name: 'icon-cache-bust-html',
    transformIndexHtml(html) {
      let out = html
      for (const { from, to } of REPLACEMENTS) {
        if (!out.includes(from)) {
          throw new Error(
            `[icon-cache-bust-html] expected literal not found in index.html: ${from}\n` +
            `Update the REPLACEMENTS table in vite.config.js to match the current tag formatting.`,
          )
        }
        out = out.replace(from, to())
      }
      return out
    },
  }
}

// Requirement: the served document must carry real body text (see
//   src/seo/landingContent.ts for why — the deployed page measured ZERO
//   crawlable characters).
// Approach: build-only string injection INTO the existing mount point. React's
//   first render replaces the container's children, so there is no removal step
//   to wire and no shell that can outlive the handoff.
// Fail-loud: the mount point literal must exist. If someone renames or
//   reformats it the build stops, rather than silently shipping an empty
//   document again — which is how this went unnoticed in the first place.
// Dev is left untouched: verify against a real build (`vite preview`), which is
//   the only view a crawler ever gets.
function seoLandingHtml() {
  const MOUNT = '<div id="root"></div>'
  return {
    name: 'seo-landing-html',
    apply: 'build',
    transformIndexHtml(html) {
      if (!html.includes(MOUNT)) {
        throw new Error(
          `[seo-landing-html] mount point literal not found in index.html: ${MOUNT}\n` +
          'Update MOUNT to match, or the built page ships with no crawlable body text.',
        )
      }
      return html.replace(MOUNT, `<div id="root">${SEO_LANDING_HTML}</div>`)
    },
  }
}

// Requirement: exactly one Buffer implementation in the production bundle.
// Approach: resolve the plugin's injected `vite-plugin-node-polyfills/shims/buffer`
//   import to its ESM file before any other resolver runs.
// Why: Vite 6 adds the `require` export condition when a CommonJS module imports
//   (Vite 5 did not). The plugin maps `require` to index.cjs and `import` to
//   index.js, so browserify-zlib and png-chunk-itxt got a second Buffer copy in
//   the eager entry chunk, adding ~28 KB raw to every cold load.
// Alternatives:
//   - Newer vite-plugin-node-polyfills (0.24.0, 0.28.0): same dual exports, same duplicate. Rejected.
//   - resolve.alias entry for the specifier: Rejected. The CommonJS import path does not go through it.
//   - Accept the duplicate: Rejected. Extra initial JS, and two Buffer classes live at once.
function pinBufferShimToEsm() {
  const BUFFER_SHIM_ESM = resolve(__dirname, 'node_modules/vite-plugin-node-polyfills/shims/buffer/dist/index.js')
  return {
    name: 'pin-buffer-shim-esm',
    apply: 'build',
    enforce: 'pre',
    resolveId(source) {
      return source === 'vite-plugin-node-polyfills/shims/buffer' ? BUFFER_SHIM_ESM : null
    },
  }
}

// https://vite.dev/config/
// Requirement: image metadata libs (node-webpmux, png-chunk-itxt) expect Node Buffer/zlib/fs/path in prod bundles.
// Approach: vite-plugin-node-polyfills for Buffer+zlib; fs/path aliased to empty stubs (browser uses buffers only).
// Alternatives:
//   - Hand-rolled WebP RIFF writer: Rejected — review / embed.js policy
export default defineConfig({
  resolve: {
    alias: {
      fs: resolve(__dirname, 'src/shims/node-fs-stub.js'),
      path: resolve(__dirname, 'src/shims/node-path-stub.js'),
    },
  },
  plugins: [
    pinBufferShimToEsm(),
    nodePolyfills({
      include: ['buffer', 'zlib'],
      globals: {
        Buffer: true,
        global: true,
      },
    }),
    tailwindcss(),
    react(),
    seoLandingHtml(),
    // Must run before VitePWA — locks the contract even though VitePWA only
    // injects <link rel="manifest"> today. Defensive against future plugin
    // behavior changes on either side.
    iconCacheBustHtml(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'CanvaGrid',
        short_name: 'CanvaGrid',
        description: 'CanvaGrid - Create social media ads for LinkedIn, Facebook, Instagram, Twitter/X, and TikTok',
        // Requirement: Colors match DaisyUI lofi (light) / black (dark) default themes.
        // theme_color = lofi neutral (#808080), background_color = black base-100 (#000000).
        theme_color: '#808080',
        background_color: '#000000',
        display: 'standalone',
        // Requirement: Without this, Chrome may skip beforeinstallprompt if it
        // thinks a native app exists. Ref: gp-props Implementation Patterns.
        prefer_related_applications: false,
        // Requirement: Explicit id prevents Chrome from deriving identity from start_url.
        // Without this, changing start_url would break install identity for existing users.
        id: '/',
        scope: '/',
        start_url: '/',
        // Requirement: Separate icon entries per purpose — never combine "any maskable".
        // Dedicated 1024px maskable icon ensures proper safe-zone rendering on all platforms.
        icons: [
          {
            src: versioned('icon.svg'),
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          },
          {
            src: versioned('pwa-192x192.png'),
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: versioned('pwa-512x512.png'),
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: versioned('pwa-maskable-1024.png'),
            sizes: '1024x1024',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'pwa-*.png', 'apple-touch-icon.png', 'favicon.png', 'icon.svg'],
        // Requirement: Without `/^v$/`, Workbox precache only matches un-versioned
        // URLs — versioned icon requests fall through to network, breaking offline.
        // `cleanupOutdatedCaches` deletes precache stores from older workbox
        // major versions (defense-in-depth across SW upgrades).
        cleanupOutdatedCaches: true,
        ignoreURLParametersMatching: [/^utm_/, /^v$/],
        // Why these runtime caches at all when the browser HTTP cache already
        // covers Google Fonts? Two reasons:
        //   1. Offline support — HTTP cache obeys server Cache-Control and may
        //      evict; SW cache is durable until our maxAgeSeconds. Without
        //      this, going offline mid-session loses chosen fonts.
        //   2. PWA standalone mode — some browsers treat installed PWAs as a
        //      separate context with its own (often colder) HTTP cache.
        // Cache names bumped to *-v2 to abandon opaque (status 0) responses
        // captured under the old name. Those came from no-cors <link> tags;
        // returning them to the new crossorigin="anonymous" requests fails
        // CORS and breaks both display and html-to-image's font reads.
        // `statuses: [200]` refuses opaque entries going forward.
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-cache-v2',
              expiration: {
                // 24 font families in fonts.ts, each one CSS file. 10 entries
                // suffices for typical use (1–2 active + recent picks) since
                // Workbox evicts least-recently-used.
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'gstatic-fonts-cache-v2',
              expiration: {
                // Each font family pulls multiple woff2 files (≈3 weights ×
                // multiple subsets) — 10 was too tight, anyone using 2-3
                // families would thrash. 30 covers the realistic working set.
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 365 // 1 year
              },
              cacheableResponse: {
                statuses: [200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/gh\/devmade-ai\/canva-grid-assets(@[^/]+)?\/.*manifest\.json(\?.*)?$/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'sample-manifest-cache',
              networkTimeoutSeconds: 5,
              // Requirement: an installed user must find the manifest in cache
              //   whatever hour they come back.
              // Approach: match ignoring the query string.
              // Why: the caller appends ?v=<hours since epoch>, which changes
              //   every hour — and `ignoreURLParametersMatching` applies ONLY to
              //   precache lookups, never to runtime routes. So each hour wrote a
              //   NEW entry under a new key, and with maxEntries: 1 the previous
              //   one was evicted immediately. An installed user was
              //   offline-capable for at most ONE HOUR after their last online
              //   visit; after that the lookup missed and the section showed
              //   "Could not load sample images. Check your connection." while a
              //   perfectly good copy had just been thrown away.
              // Alternatives:
              //   - Drop the ?v= cache-bust: rejected — it exists to get past
              //     jsDelivr's edge cache on the @main URL, a real problem the
              //     call site documents.
              //   - Raise maxEntries to 24: rejected — papers over the key
              //     explosion rather than removing it, and still fails anyone
              //     away for more than a day.
              matchOptions: {
                ignoreSearch: true
              },
              expiration: {
                maxEntries: 1,
                maxAgeSeconds: 60 * 60 * 24 * 7 // 7 days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          },
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/gh\/devmade-ai\/canva-grid-assets(@[^/]+)?\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'sample-images-cache',
              expiration: {
                maxEntries: 200,
                maxAgeSeconds: 60 * 60 * 24 * 30 // 30 days
              },
              cacheableResponse: {
                statuses: [0, 200]
              }
            }
          }
        ]
      }
    })
  ],
  build: {
    // Requirement: Pre-fix, the entire app + 600KB of heavy export deps
    // (pdf-lib, jszip, html-to-image) shipped in one 1.1MB chunk, exceeding
    // Vite's 500KB warning threshold. Even though everything still loads on
    // first paint, splitting into long-lived vendor chunks improves cache
    // hit rate on app updates: only the small `index-*.js` chunk re-downloads
    // when our code changes; vendor chunks stay cached for as long as their
    // version is in package.json.
    // Approach: manualChunks groups deps by stability and size band.
    //   - vendor-react: rarely changes, foundational
    //   - vendor-pdf:   pdf-lib (~400KB) — only re-downloaded on lib bumps
    //   - vendor-export: zip + image rendering (~150KB) — same
    //   - vendor-text:  marked + dompurify (~70KB) — same
    // Alternatives:
    //   - React.lazy(ExportButtons): Rejected — ExportButtons is always
    //     visible in the desktop sidebar; lazy loading would show a Suspense
    //     fallback on every cold load, a real UX regression.
    //   - Single vendor chunk: Rejected — pdf-lib alone is bigger than every
    //     other dep combined; bumping it would invalidate the whole vendor
    //     chunk for users.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react-dom|react)\//.test(id)) return 'vendor-react'
          if (id.includes('pdf-lib')) return 'vendor-pdf'
          if (
            id.includes('html-to-image')
            || id.includes('jszip')
            || id.includes('file-saver')
          ) return 'vendor-export'
          if (id.includes('marked') || id.includes('dompurify')) return 'vendor-text'
          // image-metadata libs stay in the lazy embed chunk — isolating them here
          // made Vite modulepreload the chunk at startup before Buffer is defined.
          return undefined
        },
      },
    },
  },
})
