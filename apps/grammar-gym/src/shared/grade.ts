import type { Question } from './types'

export function normalizeAnswer(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:]+$/g, '')
    .trim()
}

export function normalizeStemKey(stem: string): string {
  return stem.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function stemHasBlank(stem: string): boolean {
  return /_{2,}/.test(stem)
}

export function gradeAnswer(question: Question, userAnswer: string): boolean {
  if (question.type === 'mcq') {
    return Number(userAnswer) === question.answerIndex
  }

  const normalized = normalizeAnswer(userAnswer)
  if (!normalized) return false
  return (question.answers ?? []).some((answer) => normalizeAnswer(answer) === normalized)
}

export function formatCorrectAnswer(question: Question): string {
  if (question.type === 'mcq') {
    const index = question.answerIndex ?? -1
    const option = index >= 0 ? question.options?.[index] : null
    return option ? `${String.fromCharCode(65 + index)}. ${option}` : '—'
  }

  return question.answers?.join(' / ') || '—'
}

export function formatUserAnswer(question: Question, userAnswer: string): string {
  if (!userAnswer.trim()) return '未作答'
  if (question.type === 'mcq') {
    const index = Number(userAnswer)
    const option = Number.isInteger(index) ? question.options?.[index] : null
    return option ? `${String.fromCharCode(65 + index)}. ${option}` : userAnswer
  }
  return userAnswer
}
