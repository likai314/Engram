import type { InputKind, Language } from './types'

export const MAX_INPUT_CHARS = 4000

export function detectLanguage(text: string): Language {
  const cjk = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length
  const latin = (text.match(/[a-z]/gi) ?? []).length

  if (cjk > 0 && latin > 0) return 'mixed'
  if (cjk > 0) return 'zh'
  if (latin > 0) return 'en'
  return 'unknown'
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

export function previewText(text: string, max = 120): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine
}
