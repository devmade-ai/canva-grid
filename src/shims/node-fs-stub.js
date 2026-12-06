// Requirement: node-webpmux CJS statically references fs in Node branch; Vite/Rollup may still resolve it.
// Approach: Empty stub — browser path uses in-memory buffers only (io.js window branch).
// Alternatives:
//   - Do not bundle node-webpmux: Rejected — review requires browser-safe embed path with this library.

export default {}