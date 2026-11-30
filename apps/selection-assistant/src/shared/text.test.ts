import { describe, expect, it } from 'vitest'
import { classifyInput, detectLanguage, MAX_INPUT_CHARS } from './text'

describe('detectLanguage', () => {
  it('detects English', () => {
    expect(detectLanguage('Hello world')).toBe('en')
  })

  it('detects Chinese', () => {
    expect(detectLanguage('你好，世界')).toBe('zh')
  })

  it('detects mixed text', () => {
    expect(detectLanguage('Hello 你好')).toBe('mixed')
  })

  it('returns unknown for symbols and numbers', () => {
    expect(detectLanguage('123 456')).toBe('unknown')
  })
})

describe('classifyInput', () => {
  it('detects a single word', () => {
    expect(classifyInput('hello')).toBe('word')
    expect(classifyInput("don't")).toBe('word')
    expect(classifyInput('well-known')).toBe('word')
  })

  it('detects a sentence', () => {
    expect(classifyInput('This is a sentence.')).toBe('sentence')
  })

  it('detects a paragraph', () => {
    expect(classifyInput('One. Two. Three.')).toBe('paragraph')
    expect(classifyInput('a '.repeat(200))).toBe('paragraph')
  })
})

describe('input limit', () => {
  it('exposes a 4000 character limit', () => {
    expect(MAX_INPUT_CHARS).toBe(4000)
  })
})
