import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Question } from '../shared/types'
import { GrammarDb } from './db'

let directory = ''
let db: GrammarDb

function makeQuestion(overrides: Partial<Question> = {}): Question {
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

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'grammar-gym-test-'))
  db = new GrammarDb(join(directory, 'test.db'))
})

afterEach(() => {
  db.close()
  rmSync(directory, { recursive: true, force: true })
})

describe('question storage', () => {
  it('inserts and selects a question', () => {
    const question = makeQuestion()
    expect(db.insertQuestion(question)).toBe(true)
    expect(db.insertQuestion(question)).toBe(false)

    const picked = db.pickQuestions({
      topicIds: [question.topicId],
      types: ['mcq'],
      difficulty: 0,
      limit: 5
    })

    expect(picked).toHaveLength(1)
    expect(picked[0].stem).toBe(question.stem)
  })

  it('filters by type and difficulty', () => {
    db.insertQuestion(makeQuestion())
    db.insertQuestion(
      makeQuestion({
        id: 'q2',
        type: 'fill',
        difficulty: 1,
        options: null,
        answerIndex: null,
        answers: ['which'],
        stem: 'The book ____ I bought is interesting. ____'
      })
    )

    expect(
      db.pickQuestions({
        topicIds: ['clauses.relative'],
        types: ['fill'],
        difficulty: 1,
        limit: 5
      })
    ).toHaveLength(1)

    expect(
      db.pickQuestions({
        topicIds: ['clauses.relative'],
        types: ['mcq'],
        difficulty: 1,
        limit: 5
      })
    ).toHaveLength(0)
  })
})

describe('sessions and attempts', () => {
  it('records a correct attempt and finishes the session', () => {
    const question = makeQuestion()
    db.insertQuestion(question)
    const session = db.createSession(
      {
        topicIds: [question.topicId],
        count: 1,
        difficulty: 0,
        types: ['mcq']
      },
      [question]
    )

    db.recordAttempt({
      sessionId: session.id,
      question,
      userAnswer: '1',
      correct: true
    })

    const summary = db.finishSession(session.id)
    expect(summary.total).toBe(1)
    expect(summary.answered).toBe(1)
    expect(summary.correct).toBe(1)
    expect(summary.accuracy).toBe(1)

    const stats = db.getStats(new Date(0).toISOString())
    expect(stats.attempts).toBe(1)
    expect(stats.correct).toBe(1)
    expect(stats.todayAttempts).toBe(1)

    expect(db.listSessions()).toHaveLength(1)
  })

  it('keeps the latest wrong answer in the wrongbook and removes it after a correct retry', () => {
    const question = makeQuestion()
    db.insertQuestion(question)

    const first = db.createSession(
      {
        topicIds: [question.topicId],
        count: 1,
        difficulty: 0,
        types: ['mcq']
      },
      [question]
    )
    db.recordAttempt({
      sessionId: first.id,
      question,
      userAnswer: '0',
      correct: false
    })
    db.finishSession(first.id)

    expect(db.getWrongQuestions()).toHaveLength(1)

    const second = db.createSession(
      {
        topicIds: [question.topicId],
        count: 1,
        difficulty: 0,
        types: ['mcq']
      },
      [question]
    )
    db.recordAttempt({
      sessionId: second.id,
      question,
      userAnswer: '1',
      correct: true
    })
    db.finishSession(second.id)

    expect(db.getWrongQuestions()).toHaveLength(0)
  })
})

describe('flagging and editing', () => {
  it('hides a flagged question and restores it after correction', () => {
    const question = makeQuestion()
    db.insertQuestion(question)

    db.flagQuestion(question.id, '答案有争议')
    expect(db.getQuestion(question.id)?.status).toBe('flagged')
    expect(db.getFlaggedQuestions()).toHaveLength(1)
    expect(
      db.pickQuestions({
        topicIds: [question.topicId],
        types: ['mcq'],
        difficulty: 0,
        limit: 5
      })
    ).toHaveLength(0)

    const updated = db.updateQuestion({
      id: question.id,
      stem: 'The book ____ I bought yesterday is interesting.',
      options: ['who', 'which', 'where', 'when'],
      answerIndex: 1,
      answers: null,
      explanation: '先行词是物，关系词在从句中作宾语，用 which。',
      difficulty: 2
    })

    expect(updated.status).toBe('corrected')
    expect(updated.version).toBe(2)
    expect(db.getFlaggedQuestions()).toHaveLength(0)
    expect(
      db.pickQuestions({
        topicIds: [question.topicId],
        types: ['mcq'],
        difficulty: 0,
        limit: 5
      })
    ).toHaveLength(1)
    expect(db.getStats(new Date(0).toISOString()).flaggedCount).toBe(0)
  })

  it('does not overwrite a corrected seed question on seed upsert', () => {
    const question = makeQuestion()
    db.upsertSeedQuestions([question])

    db.updateQuestion({
      id: question.id,
      stem: 'The book ____ I bought yesterday is interesting.',
      options: ['who', 'which', 'where', 'when'],
      answerIndex: 1,
      answers: null,
      explanation: '修正后的解析。',
      difficulty: 2
    })

    db.upsertSeedQuestions([question])

    const stored = db.getQuestion(question.id)
    expect(stored?.version).toBe(2)
    expect(stored?.status).toBe('corrected')
  })
})
