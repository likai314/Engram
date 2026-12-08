import type { InputKind, Language } from './types'

export const MAX_INPUT_CHARS = 4000

export function detectLanguage(text: string): Language {
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length
  const latinWords = (text.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) ?? []).length

  if (cjk === 0 && latinWords === 0) return 'unknown'
  if (cjk === 0) return 'en'
  if (latinWords === 0) return 'zh'

  const total = cjk + latinWords
  if (total < 4) return 'mixed'

  // Chinese characters and English words are different units, but this
  // ratio still reflects which language carries most of the sentence.
  const cjkShare = cjk / total
  if (cjkShare >= 0.6) return 'zh'
  if (cjkShare <= 0.4) return 'en'
  return 'mixed'
}

export function classifyInput(text: string): InputKind {
  const trimmed = text.trim()

  if (/^[a-z][a-z'’-]*$/i.test(trimmed)) return 'word'

  const sentenceEnds = (trimmed.match(/[.!?。！？]/g) ?? []).length
  if (sentenceEnds <= 2 && trimmed.length <= 240) return 'sentence'
  return 'paragraph'
}

export function actionAppliesTo(language: Language, appliesTo: Language[]): boolean {
  return appliesTo.includes(language)
}

export function normalizeInput(text: string): string {
  return text.replace(/\r\n/g, '\n').trim()
}

export function isInputTooLong(text: string): boolean {
  return normalizeInput(text).length > MAX_INPUT_CHARS
}

export function isEnglishWordOrPhrase(text: string): boolean {
  const normalized = text.trim()
  if (!normalized) return false

  if (/^[A-Za-z][A-Za-z'’-]*[.!?,;:]?$/.test(normalized)) return true
  if (/[.!?。！？]/.test(normalized)) return false

  const words = normalized.split(/\s+/).filter(Boolean)
  if (words.length < 2 || words.length > 4) return false
  if (!words.every((word) => /^[A-Za-z][A-Za-z'’-]*$/.test(word))) return false

  // Short subject-led strings such as "This is fine" or "I love you"
  // are sentences even without punctuation.
  if (/^(i|you|he|she|it|we|they|this|that|these|those)$/i.test(words[0])) {
    return false
  }

  return true
}

export function defaultActionForText(text: string): string | null {
  const language = detectLanguage(text)

  if (language === 'zh') return 'translate-en'
  if (language === 'mixed') return 'translate-zh'
  if (language === 'en') {
    return isEnglishWordOrPhrase(text) ? 'translate-zh' : 'grammar'
  }

  return null
}

export function previewText(text: string, max = 120): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine
}
