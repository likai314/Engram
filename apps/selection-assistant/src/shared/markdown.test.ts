import { describe, expect, it } from 'vitest'
import { extractCorrection, parseSections } from './markdown'

describe('parseSections', () => {
  it('splits markdown level-two sections', () => {
    const sections = parseSections('## 改后\n\nThis is fine.\n\n## 说明\n\n- No changes.')
    expect(sections).toEqual([
      { title: '改后', body: 'This is fine.' },
      { title: '说明', body: '- No changes.' }
    ])
  })

  it('keeps content before the first heading', () => {
    expect(parseSections('intro\n\n## 译文\n\n你好')).toEqual([
      { title: '', body: 'intro' },
      { title: '译文', body: '你好' }
    ])
  })
})

describe('extractCorrection', () => {
  const markdown = '## 改后\n\nThis is correct.\n\n## 说明\n\n- Changed a word.'

  it('extracts only the corrected text', () => {
    expect(extractCorrection(markdown, ['改后']).corrected).toBe('This is correct.')
  })

  it('builds a corrected text plus explanation copy', () => {
    const parts = extractCorrection(markdown, ['改后'])
    expect(parts.withNotes).toBe('This is correct.\n\n说明\n- Changed a word.')
  })

  it('returns empty corrected text when the section is missing', () => {
    const parts = extractCorrection('## 说明\n\n- Nothing', ['改后'])
    expect(parts.corrected).toBe('')
    expect(parts.withNotes).toBe('说明\n- Nothing')
  })
})
