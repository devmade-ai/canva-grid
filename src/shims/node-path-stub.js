// Requirement: Satisfy node-webpmux path import when Rollup bundles the Node-only branch.
// Approach: Minimal basename stub (unused in browser buffer-only flows).

export function basename(p) {
  const s = String(p ?? '')
  const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'))
  return i >= 0 ? s.slice(i + 1) : s
}

export default { basename }