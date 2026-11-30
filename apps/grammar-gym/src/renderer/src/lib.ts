import type { AnswerResult, Difficulty, QuestionType, TopicGroup } from '../../shared/types'

export interface SessionAnswerRecord {
  userAnswer: string
  result: AnswerResult
}

export type SessionAnswerMap = Record<string, SessionAnswerRecord>

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

export function formatDate(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes === 0) return `${seconds} 秒`
  return `${minutes} 分 ${seconds} 秒`
}

export function typeLabel(type: QuestionType): string {
  return type === 'mcq' ? '单选题' : '词形填空'
}

export function difficultyLabel(difficulty: Difficulty | number): string {
  if (difficulty === 1) return '基础'
  if (difficulty === 2) return '中等'
  if (difficulty === 3) return '挑战'
  return '混合'
}

export function difficultyDots(difficulty: Difficulty | number): string {
  const value = Math.min(3, Math.max(1, difficulty))
  return `${'●'.repeat(value)}${'○'.repeat(3 - value)}`
}

export function percentage(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—'
  return `${Math.round(value * 100)}%`
}

export function findTopic(groups: TopicGroup[], topicId: string): { name: string; grade: string } | null {
  for (const group of groups) {
    const topic = group.topics.find((item) => item.id === topicId)
    if (topic) return { name: topic.name, grade: topic.grade }
  }
  return null
}

export function topicName(groups: TopicGroup[], topicId: string): string {
  return findTopic(groups, topicId)?.name ?? topicId
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function todayLabel(): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long'
  }).format(new Date())
}
