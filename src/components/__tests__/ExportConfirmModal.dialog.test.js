/**
 * @jest-environment jsdom
 */
import { describe, test, expect, jest } from '@jest/globals'
import { render, screen, fireEvent } from '@testing-library/react'
import ExportConfirmModal from '../ExportConfirmModal'

describe('ExportConfirmModal', () => {
  test('Enter submits with resolved empty name fallback', () => {
    const onConfirm = jest.fn()
    const onClose = jest.fn()
    render(
      <ExportConfirmModal
        isOpen
        onClose={onClose}
        onConfirm={onConfirm}
        defaultBaseName="251203 - Instagram - Hello"
        extension="png"
        creatorName=""
        exportKind="single"
      />,
    )

    const fileInput = screen.getByTestId('export-confirm-filename')
    fireEvent.change(fileInput, { target: { value: '   ' } })
    fireEvent.submit(fileInput.closest('form'))

    expect(onConfirm).toHaveBeenCalledWith({
      kind: 'single',
      baseName: '251203 - Instagram - Hello',
      creatorName: '',
    })
  })
})