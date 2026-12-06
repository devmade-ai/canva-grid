import { describe, test, expect } from '@jest/globals'
import {
  CREATOR_NAME_DEFAULT,
  ensureCreatorNameOnLoadedState,
  clampCreatorNameInput,
  CREATOR_NAME_MAX_LENGTH,
} from '../designStateMerge.js'

describe('designStateMerge creatorName', () => {
  test('default constant is empty string', () => {
    expect(CREATOR_NAME_DEFAULT).toBe('')
  })

  test('ensureCreatorNameOnLoadedState fills missing field on old saves', () => {
    const loaded = { platform: 'instagram-story', pages: [null] }
    ensureCreatorNameOnLoadedState(loaded)
    expect(loaded.creatorName).toBe('')
  })

  test('ensureCreatorNameOnLoadedState preserves saved creatorName', () => {
    const loaded = { creatorName: 'Studio North' }
    ensureCreatorNameOnLoadedState(loaded)
    expect(loaded.creatorName).toBe('Studio North')
  })

  test('clampCreatorNameInput caps at max length', () => {
    const long = 'x'.repeat(CREATOR_NAME_MAX_LENGTH + 20)
    expect(clampCreatorNameInput(long).length).toBe(CREATOR_NAME_MAX_LENGTH)
  })
})