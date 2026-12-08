import { describe, expect, it } from 'vitest'
import { actionsForLanguage, getAction, isRecordedAction } from './actions'

describe('actions', () => {
  it('offers polite wording for English and mixed input only', () => {
    expect(actionsForLanguage('en').some((action) => action.id === 'polite')).toBe(true)
    expect(actionsForLanguage('mixed').some((action) => action.id === 'polite')).toBe(true)
    expect(actionsForLanguage('zh').some((action) => action.id === 'polite')).toBe(false)
  })

  it('registers the polite shortcut without recording it in history', () => {
    expect(getAction('polite')?.shortcut).toBe('Control+Alt+6')
    expect(isRecordedAction('polite')).toBe(false)
  })
})
