import { describe, expect, it } from 'vitest'
import type { Question } from './types'
import {
  formatCorrectAnswer,
  formatUserAnswer,
  gradeAnswer,
  normalizeAnswer,
  normalizeStemKey,
  stemHasBlank
} from './grade'

function question(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1',
    topicId: 'clauses.relative',
    type: 'mcq',
    difficulty: 2,
    stem: 'The book ____ I bought is interesting.',
    options: ['who', 'which', 'where', 'when'],
    answerIndex: 1,
    answers: null,
    explanation: '先行词是物，关系词作宾语。',
    source: 'seed',
    status: 'verified',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  }
}

describe('gradeAnswer', () => {
  it('grades a multiple-choice answer by index', () => {
    expect(gradeAnswer(question(), '1')).toBe(true)
    expect(gradeAnswer(question(), '0')).toBe(false)
  })

  it('grades a fill answer case-insensitively and accepts variants', () => {
    const fill = question({
      type: 'fill',
      options: null,
      answerIndex: null,
      answers: ['who', 'that'],
      stem: 'The girl ____ won the prize is my sister.'
    })
    expect(gradeAnswer(fill, 'WHO')).toBe(true)
    expect(gradeAnswer(fill, ' that ')).toBe(true)
    expect(gradeAnswer(fill, 'which')).toBe(false)
  })

  it('ignores trailing punctuation in fill answers', () => {
    const fill = question({
      type: 'fill',
      options: null,
      answerIndex: null,
      answers: ['has finished'],
      stem: 'He ____ (finish) his homework already.'
    })
    expect(gradeAnswer(fill, 'Has Finished.')).toBe(true)
  })
})

describe('answer formatting', () => {
  it('formats the correct option with its letter', () => {
    expect(formatCorrectAnswer(question())).toBe('B. which')
  })

  it('formats the user option with its letter', () => {
    expect(formatUserAnswer(question(), '2')).toBe('C. where')
  })

  it('joins accepted fill answers', () => {
    const fill = question({
      type: 'fill',
      options: null,
      answerIndex: null,
      answers: ['who', 'that'],
      stem: 'The girl ____ won the prize is my sister.'
    })
    expect(formatCorrectAnswer(fill)).toBe('who / that')
  })

  it('falls back to the raw answer for an invalid option index', () => {
    expect(formatUserAnswer(question(), '9')).toBe('9')
  })
})

describe('normalization', () => {
  it('normalizes whitespace and case', () => {
    expect(normalizeAnswer('  Has   Finished. ')).toBe('has finished')
  })

  it('normalizes a stem for duplicate detection', () => {
    expect(normalizeStemKey('  The   Book ____ I bought. ')).toBe('the book ____ i bought.')
  })

  it('detects blanks', () => {
    expect(stemHasBlank('He ____ home.')).toBe(true)
    expect(stemHasBlank('He goes home.')).toBe(false)
  })
})
