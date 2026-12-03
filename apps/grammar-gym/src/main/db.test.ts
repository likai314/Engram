import { mkdtempSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Question } from '../shared/types'
import { GrammarDb } from './db'

let directory = ''
let db: GrammarDb
let profileId = ''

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
    source: 'ai',
    status: 'verified',
    version: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides
  }
}

function startSession(ownerId: string, question: Question) {
  return db.createSession(
    {
      topicIds: [question.topicId],
      count: 1,
      difficulty: 0,
      types: ['mcq']
    },
    [question],
    ownerId
  )
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'grammar-gym-test-'))
  db = new GrammarDb(join(directory, 'test.db'))
  profileId = db.getActiveProfile().id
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
      limit: 5,
      profileId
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
        limit: 5,
        profileId
      })
    ).toHaveLength(1)

    expect(
      db.pickQuestions({
        topicIds: ['clauses.relative'],
        types: ['mcq'],
        difficulty: 1,
        limit: 5,
        profileId
      })
    ).toHaveLength(0)
  })
})

describe('sessions and attempts', () => {
  it('records a correct attempt and finishes the session', () => {
    const question = makeQuestion()
    db.insertQuestion(question)
    const session = startSession(profileId, question)

    db.recordAttempt({
      profileId,
      sessionId: session.id,
      question,
      userAnswer: '1',
      correct: true
    })

    const summary = db.finishSession(session.id, profileId)
    expect(summary.total).toBe(1)
    expect(summary.answered).toBe(1)
    expect(summary.correct).toBe(1)
    expect(summary.accuracy).toBe(1)

    const stats = db.getStats(profileId, new Date(0).toISOString())
    expect(stats.attempts).toBe(1)
    expect(stats.correct).toBe(1)
    expect(stats.todayAttempts).toBe(1)

    expect(db.listSessions(profileId)).toHaveLength(1)
  })

  it('keeps the latest wrong answer in the wrongbook and removes it after a correct retry', () => {
    const question = makeQuestion()
    db.insertQuestion(question)

    const first = startSession(profileId, question)
    db.recordAttempt({
      profileId,
      sessionId: first.id,
      question,
      userAnswer: '0',
      correct: false
    })
    db.finishSession(first.id, profileId)

    expect(db.getWrongQuestions(profileId)).toHaveLength(1)

    const second = startSession(profileId, question)
    db.recordAttempt({
      profileId,
      sessionId: second.id,
      question,
      userAnswer: '1',
      correct: true
    })
    db.finishSession(second.id, profileId)

    expect(db.getWrongQuestions(profileId)).toHaveLength(0)
  })

  it('isolates sessions, stats and wrong answers by profile', () => {
    const question = makeQuestion()
    db.insertQuestion(question)
    const other = db.createProfile('另一个账户')

    const first = startSession(profileId, question)
    db.recordAttempt({
      profileId,
      sessionId: first.id,
      question,
      userAnswer: '0',
      correct: false
    })
    db.finishSession(first.id, profileId)

    const second = startSession(other.id, question)
    db.recordAttempt({
      profileId: other.id,
      sessionId: second.id,
      question,
      userAnswer: '1',
      correct: true
    })
    db.finishSession(second.id, other.id)

    expect(db.getStats(profileId, new Date(0).toISOString()).attempts).toBe(1)
    expect(db.getStats(other.id, new Date(0).toISOString()).attempts).toBe(1)
    expect(db.getWrongQuestions(profileId)).toHaveLength(1)
    expect(db.getWrongQuestions(other.id)).toHaveLength(0)
    expect(db.listSessions(profileId)).toHaveLength(1)
    expect(db.listSessions(other.id)).toHaveLength(1)
  })
})

describe('flagging and editing', () => {
  it('hides a flagged question for one profile and restores it after correction', () => {
    const question = makeQuestion()
    db.insertQuestion(question)
    const other = db.createProfile('另一个账户')

    db.flagQuestion(profileId, question.id, '答案有争议')
    expect(db.getQuestion(question.id)?.status).toBe('verified')
    expect(db.getFlaggedQuestions(profileId)).toHaveLength(1)
    expect(db.getFlaggedQuestions(other.id)).toHaveLength(0)
    expect(
      db.pickQuestions({
        topicIds: [question.topicId],
        types: ['mcq'],
        difficulty: 0,
        limit: 5,
        profileId
      })
    ).toHaveLength(0)
    expect(
      db.pickQuestions({
        topicIds: [question.topicId],
        types: ['mcq'],
        difficulty: 0,
        limit: 5,
        profileId: other.id
      })
    ).toHaveLength(1)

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
    expect(db.getFlaggedQuestions(profileId)).toHaveLength(0)
    expect(
      db.pickQuestions({
        topicIds: [question.topicId],
        types: ['mcq'],
        difficulty: 0,
        limit: 5,
        profileId
      })
    ).toHaveLength(1)
    expect(db.getStats(profileId, new Date(0).toISOString()).flaggedCount).toBe(0)
  })
})

describe('migration from v1', () => {
  it('creates a default profile and assigns existing data to it', () => {
    const path = join(directory, 'v1.db')
    const raw = new DatabaseSync(path)
    raw.exec(`
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE questions (
        id TEXT PRIMARY KEY,
        topic_id TEXT NOT NULL,
        type TEXT NOT NULL,
        difficulty INTEGER NOT NULL,
        stem TEXT NOT NULL,
        stem_key TEXT NOT NULL,
        options_json TEXT,
        answer_json TEXT NOT NULL,
        explanation TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        last_used_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (topic_id, stem_key)
      );
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        topics_json TEXT NOT NULL,
        question_ids_json TEXT NOT NULL,
        mode TEXT NOT NULL,
        created_at TEXT NOT NULL,
        completed_at TEXT,
        total INTEGER NOT NULL,
        correct INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE attempts (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        question_version INTEGER NOT NULL,
        user_answer TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE flags (
        id TEXT PRIMARY KEY,
        question_id TEXT NOT NULL,
        reason TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      PRAGMA user_version = 1;
    `)

    const now = '2026-01-01T00:00:00.000Z'
    raw
      .prepare(
        `INSERT INTO questions (
           id, topic_id, type, difficulty, stem, stem_key, options_json, answer_json,
           explanation, source, status, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'q1',
        'clauses.relative',
        'mcq',
        2,
        'The book ____ I bought is interesting.',
        'the book ____ i bought is interesting.',
        '["who","which","where","when"]',
        '{"answerIndex":1,"answers":null}',
        '先行词是物。',
        'ai',
        'verified',
        1,
        now,
        now
      )
    raw
      .prepare(
        'INSERT INTO sessions (id, topics_json, question_ids_json, mode, created_at, completed_at, total, correct) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run('s1', '["clauses.relative"]', '["q1"]', 'practice', now, now, 1, 0)
    raw
      .prepare(
        'INSERT INTO attempts (id, session_id, question_id, question_version, user_answer, is_correct, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run('a1', 's1', 'q1', 1, '0', 0, now)
    raw
      .prepare(
        'INSERT INTO flags (id, question_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run('f1', 'q1', '旧版标记', 'open', now)
    raw.close()

    const migrated = new GrammarDb(path)
    const profile = migrated.getActiveProfile()
    expect(migrated.listProfiles()).toHaveLength(1)
    expect(profile.name).toBe('默认账户')
    expect(migrated.listSessions(profile.id)).toHaveLength(1)
    expect(migrated.getStats(profile.id, new Date(0).toISOString()).attempts).toBe(1)
    expect(migrated.getFlaggedQuestions(profile.id)).toHaveLength(1)
    expect(migrated.getWrongQuestions(profile.id)).toHaveLength(0)
    migrated.close()
  })
})

describe('migration from v2', () => {
  it('removes demo questions and their attempts, flags and setting', () => {
    const path = join(directory, 'v2.db')
    const raw = new DatabaseSync(path)
    raw.exec(`
      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE questions (
        id TEXT PRIMARY KEY,
        topic_id TEXT NOT NULL,
        type TEXT NOT NULL,
        difficulty INTEGER NOT NULL,
        stem TEXT NOT NULL,
        stem_key TEXT NOT NULL,
        options_json TEXT,
        answer_json TEXT NOT NULL,
        explanation TEXT NOT NULL,
        source TEXT NOT NULL,
        status TEXT NOT NULL,
        version INTEGER NOT NULL DEFAULT 1,
        last_used_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE attempts (
        id TEXT PRIMARY KEY,
        profile_id TEXT,
        session_id TEXT NOT NULL,
        question_id TEXT NOT NULL,
        question_version INTEGER NOT NULL,
        user_answer TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE flags (
        id TEXT PRIMARY KEY,
        profile_id TEXT,
        question_id TEXT NOT NULL,
        reason TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      PRAGMA user_version = 2;
    `)

    const now = '2026-01-01T00:00:00.000Z'
    const insertQuestion = raw.prepare(
      `INSERT INTO questions (
         id, topic_id, type, difficulty, stem, stem_key, options_json, answer_json,
         explanation, source, status, version, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const question = [
      'clauses.relative',
      'mcq',
      2,
      'The book ____ I bought is interesting.',
      'the book ____ i bought is interesting.',
      '["who","which","where","when"]',
      '{"answerIndex":1,"answers":null}',
      '先行词是物。'
    ]
    insertQuestion.run('seed-q', ...question, 'seed', 'verified', 1, now, now)
    insertQuestion.run('ai-q', ...question, 'ai', 'verified', 1, now, now)

    raw
      .prepare(
        'INSERT INTO attempts (id, profile_id, session_id, question_id, question_version, user_answer, is_correct, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run('a1', 'p1', 's1', 'seed-q', 1, '0', 0, now)
    raw
      .prepare(
        'INSERT INTO attempts (id, profile_id, session_id, question_id, question_version, user_answer, is_correct, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run('a2', 'p1', 's1', 'ai-q', 1, '1', 1, now)
    raw
      .prepare(
        "INSERT INTO flags (id, profile_id, question_id, reason, status, created_at) VALUES (?, ?, ?, ?, 'open', ?)"
      )
      .run('f1', 'p1', 'seed-q', '旧版标记', now)
    raw
      .prepare("INSERT INTO settings (key, value, updated_at) VALUES ('useMock', 'false', ?)")
      .run(now)
    raw.close()

    const migrated = new GrammarDb(path)
    expect(migrated.getQuestion('seed-q')).toBeNull()
    expect(migrated.getQuestion('ai-q')?.source).toBe('ai')
    expect(migrated.getSetting('useMock')).toBeNull()
    expect(migrated.getStats('p1', new Date(0).toISOString()).attempts).toBe(1)
    expect(migrated.getFlaggedQuestions('p1')).toHaveLength(0)
    migrated.close()
  })
})

describe('profiles', () => {
  it('creates, renames and deletes profiles without touching questions', () => {
    const question = makeQuestion()
    db.insertQuestion(question)

    const second = db.createProfile('第二个账户')
    expect(db.listProfiles()).toHaveLength(2)
    expect(db.renameProfile(second.id, '改名账户').name).toBe('改名账户')
    expect(db.getProfile(second.id)?.name).toBe('改名账户')

    db.deleteProfile(second.id)
    expect(db.listProfiles()).toHaveLength(1)
    expect(db.getQuestion(question.id)).not.toBeNull()
  })

  it('refuses to delete the last profile', () => {
    expect(() => db.deleteProfile(profileId)).toThrow('至少保留一个账户')
  })

  it('keeps per-profile settings separate', () => {
    const second = db.createProfile('第二个账户')
    db.setProfileSetting(profileId, 'dailyGoal', '5')
    db.setProfileSetting(second.id, 'dailyGoal', '20')

    expect(db.getProfileSetting(profileId, 'dailyGoal')).toBe('5')
    expect(db.getProfileSetting(second.id, 'dailyGoal')).toBe('20')
  })
})
