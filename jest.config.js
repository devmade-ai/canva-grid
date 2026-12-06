export default {
  testEnvironment: 'node',
  testPathIgnorePatterns: [
    '/node_modules/',
    '/e2e/',
    'ConfirmButton.dialog.test.js',
    'SaveLoadModal.load-row-keydown.test.js',
    'useDialogSync.persist.test.js',
    'useDialogSync.focus-restore.test.js',
    'ExportConfirmModal.dialog.test.js',
  ],
  transform: {},
  moduleNameMapper: {
    // Handle .jsx imports in tests (shouldn't be needed for pure util tests)
  },
}
