import { describe, expect, it } from 'vitest'
import {
  classifyInput,
  defaultActionForText,
  detectLanguage,
  isEnglishWordOrPhrase,
  MAX_INPUT_CHARS
} from './text'

describe('detectLanguage', () => {
  it('detects English', () => {
    expect(detectLanguage('Hello world')).toBe('en')
  })

  it('detects Chinese', () => {
    expect(detectLanguage('你好，世界')).toBe('zh')
  })

  it('detects balanced mixed text', () => {
    expect(detectLanguage('Hello 你好')).toBe('mixed')
  })

  it('uses the dominant language in mixed text', () => {
    expect(
      detectLanguage('需要重启 npm run dev 让主进程加载新 action。确认后我再提交。')
    ).toBe('zh')
    expect(detectLanguage('Please open the 设置 page and click Save.')).toBe('en')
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

describe('isEnglishWordOrPhrase', () => {
  it('accepts words and short phrases', () => {
    expect(isEnglishWordOrPhrase('hello')).toBe(true)
    expect(isEnglishWordOrPhrase('Hello!')).toBe(true)
    expect(isEnglishWordOrPhrase("don't")).toBe(true)
    expect(isEnglishWordOrPhrase('give up')).toBe(true)
    expect(isEnglishWordOrPhrase('look forward to')).toBe(true)
    expect(isEnglishWordOrPhrase('as soon as possible')).toBe(true)
  })

  it('rejects sentences and subject-led strings', () => {
    expect(isEnglishWordOrPhrase('This is fine.')).toBe(false)
    expect(isEnglishWordOrPhrase('This is fine')).toBe(false)
    expect(isEnglishWordOrPhrase('I love you')).toBe(false)
    expect(isEnglishWordOrPhrase('This is a longer English sentence')).toBe(false)
  })
})

describe('defaultActionForText', () => {
  it('translates English words and short phrases to Chinese', () => {
    expect(defaultActionForText('hello')).toBe('translate-zh')
    expect(defaultActionForText('give up')).toBe('translate-zh')
    expect(defaultActionForText('look forward to')).toBe('translate-zh')
  })

  it('corrects English sentences and paragraphs', () => {
    expect(defaultActionForText('This is fine.')).toBe('grammar')
    expect(defaultActionForText('I love you')).toBe('grammar')
    expect(defaultActionForText('This is a longer English sentence')).toBe('grammar')
  })

  it('translates Chinese to English', () => {
    expect(defaultActionForText('你好')).toBe('translate-en')
    expect(defaultActionForText('你好，世界。')).toBe('translate-en')
  })

  it('translates balanced mixed input to Chinese', () => {
    expect(defaultActionForText('Hello 你好')).toBe('translate-zh')
  })

  it('chooses the action from the dominant language in mixed text', () => {
    expect(
      defaultActionForText('需要重启 npm run dev 让主进程加载新 action。确认后我再提交。')
    ).toBe('translate-en')
    expect(defaultActionForText('Please open the 设置 page and click Save.')).toBe('grammar')
  })

  it('does not auto-run for unknown input', () => {
    expect(defaultActionForText('123')).toBeNull()
    expect(defaultActionForText('')).toBeNull()
  })
})
