// Requirement: Backward-compatible merge for fields added after early saved designs
// Approach: Small pure helpers called from loadDesign — testable without pulling in useAdState
// Alternatives:
//   - Test via useAdState import: Rejected — Jest cannot parse the hook module's TS deps

export const CREATOR_NAME_DEFAULT = ''
export const CREATOR_NAME_MAX_LENGTH = 100

export function ensureCreatorNameOnLoadedState(loadedState) {
  if (loadedState.creatorName == null) {
    loadedState.creatorName = CREATOR_NAME_DEFAULT
  }
  return loadedState
}

export function clampCreatorNameInput(value) {
  return String(value ?? '').slice(0, CREATOR_NAME_MAX_LENGTH)
}