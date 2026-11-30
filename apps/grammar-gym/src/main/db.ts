import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type {
  Difficulty,
  FlaggedQuestion,
  OverallStats,
  PracticeSession,
  Question,
  QuestionSource,
  QuestionStatus,
  QuestionType,
  QuestionUpdate,
  SessionResult,
  SessionSummary,
  StartSessionInput,
  TopicStat,
  WrongQuestion
} from '../shared/types'
import { normalizeStemKey } from '../shared/grade'
import { AppError } from '../shared/errors'

const SCHEMA_VERSION = 1

interface QuestionRow {
  id: string
  topic_id: string
  type: string
  difficulty: number
  stem: string
  stem_key: string
  options_json: string | null
  answer_json: string
  explanation: string
  source: string
  status: string
  version: number
  last_used_at: string | null
  created_at: string
  updated_at: string
}

interface SessionRow {
  id: string
  topics_json: string
  question_ids_json: string
  mode: string
  created_at: string
  completed_at: string | null
  total: number
  correct: number
}

interface AttemptAggregate {
  answered: number
  correct: number
}

interface TopicAggregate {
  topic_id: string
  attempts: number
  correct: number
}

interface WrongRow extends QuestionRow {
  last_user_answer: string
  last_attempt_at: string
}

interface FlaggedRow extends QuestionRow {
  reason: string | null
  flagged_at: string
}

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

function toQuestion(row: QuestionRow): Question {
  const answer = parseJson<{ answerIndex?: number | null; answers?: string[] | null }>(
    row.answer_json,
    {}
  )

  return {
    id: row.id,
    topicId: row.topic_id,
    type: row.type as QuestionType,
    difficulty: row.difficulty as Difficulty,
    stem: row.stem,
    options: parseJson<string[] | null>(row.options_json, null),
    answerIndex: answer.answerIndex ?? null,
    answers: answer.answers ?? null,
    explanation: row.explanation,
    source: row.source as QuestionSource,
    status: row.status as QuestionStatus,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function accuracyOf(correct: number, attempts: number): number | null {
  return attempts > 0 ? correct / attempts : null
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

export interface PickQuestionsOptions {
  topicIds: string[]
  types: QuestionType[]
  difficulty: number
  limit: number
  source?: QuestionSource
  excludeIds?: string[]
}

export class GrammarDb {
  private readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA synchronous = NORMAL;')
    this.db.exec('PRAGMA busy_timeout = 5000;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  private migrate(): void {
    const row = this.db.prepare('PRAGMA user_version').get() as
      | { user_version: number }
      | undefined
    const version = row?.user_version ?? 0

    if (version > SCHEMA_VERSION) {
      throw new Error(`DATABASE_VERSION_UNSUPPORTED:${version}`)
    }

    if (version < 1) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS questions (
          id TEXT PRIMARY KEY,
          topic_id TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('mcq', 'fill')),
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

        CREATE INDEX IF NOT EXISTS idx_questions_topic_status
          ON questions(topic_id, status);

        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          topics_json TEXT NOT NULL,
          question_ids_json TEXT NOT NULL,
          mode TEXT NOT NULL,
          created_at TEXT NOT NULL,
          completed_at TEXT,
          total INTEGER NOT NULL,
          correct INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS attempts (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          question_id TEXT NOT NULL,
          question_version INTEGER NOT NULL,
          user_answer TEXT NOT NULL,
          is_correct INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
          FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
          UNIQUE (session_id, question_id)
        );

        CREATE INDEX IF NOT EXISTS idx_attempts_question_created
          ON attempts(question_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_attempts_session
          ON attempts(session_id);

        CREATE TABLE IF NOT EXISTS flags (
          id TEXT PRIMARY KEY,
          question_id TEXT NOT NULL,
          reason TEXT,
          status TEXT NOT NULL DEFAULT 'open',
          created_at TEXT NOT NULL,
          resolved_at TEXT,
          FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_flags_status
          ON flags(status, created_at DESC);

        PRAGMA user_version = 1;
      `)
    }
  }

  close(): void {
    this.db.close()
  }

  getSetting(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
      | { value: string }
      | undefined
    return row?.value ?? null
  }

  setSetting(key: string, value: string): void {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO settings (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .run(key, value, now)
  }

  deleteSetting(key: string): void {
    this.db.prepare('DELETE FROM settings WHERE key = ?').run(key)
  }

  insertQuestion(question: Question): boolean {
    const answerJson = JSON.stringify({
      answerIndex: question.answerIndex,
      answers: question.answers
    })
    const result = this.db
      .prepare(
        `INSERT OR IGNORE INTO questions (
           id, topic_id, type, difficulty, stem, stem_key, options_json, answer_json,
           explanation, source, status, version, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        question.id,
        question.topicId,
        question.type,
        question.difficulty,
        question.stem,
        normalizeStemKey(question.stem),
        question.options ? JSON.stringify(question.options) : null,
        answerJson,
        question.explanation,
        question.source,
        question.status,
        question.version,
        question.createdAt,
        question.updatedAt
      )

    return result.changes > 0
  }

  insertQuestions(questions: Question[]): void {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const question of questions) {
        this.insertQuestion(question)
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  upsertSeedQuestions(questions: Question[]): void {
    this.insertQuestions(questions)
  }

  hasStem(topicId: string, stem: string): boolean {
    const row = this.db
      .prepare('SELECT 1 AS found FROM questions WHERE topic_id = ? AND stem_key = ?')
      .get(topicId, normalizeStemKey(stem)) as { found: number } | undefined
    return Boolean(row)
  }

  getQuestion(id: string): Question | null {
    const row = this.db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as
      | QuestionRow
      | undefined
    return row ? toQuestion(row) : null
  }

  getQuestionsByIds(ids: string[]): Question[] {
    if (ids.length === 0) return []
    const rows = this.db
      .prepare(`SELECT * FROM questions WHERE id IN (${placeholders(ids.length)})`)
      .all(...ids) as unknown as QuestionRow[]
    const byId = new Map(rows.map((row) => [row.id, toQuestion(row)]))
    return ids.map((id) => byId.get(id)).filter((question): question is Question => Boolean(question))
  }

  pickQuestions(options: PickQuestionsOptions): Question[] {
    if (options.topicIds.length === 0 || options.types.length === 0) return []

    const conditions = [
      `status IN ('verified', 'corrected')`,
      `topic_id IN (${placeholders(options.topicIds.length)})`,
      `type IN (${placeholders(options.types.length)})`
    ]
    const params: Array<string | number> = [...options.topicIds, ...options.types]

    if (options.difficulty > 0) {
      conditions.push('difficulty = ?')
      params.push(options.difficulty)
    }

    if (options.source) {
      conditions.push('source = ?')
      params.push(options.source)
    }

    if (options.excludeIds && options.excludeIds.length > 0) {
      conditions.push(`id NOT IN (${placeholders(options.excludeIds.length)})`)
      params.push(...options.excludeIds)
    }

    const limit = Math.min(50, Math.max(1, Math.trunc(options.limit)))
    params.push(limit)

    const rows = this.db
      .prepare(
        `SELECT * FROM questions
         WHERE ${conditions.join(' AND ')}
         ORDER BY (last_used_at IS NULL) DESC, last_used_at ASC, RANDOM()
         LIMIT ?`
      )
      .all(...params) as unknown as QuestionRow[]

    return rows.map(toQuestion)
  }

  markQuestionsUsed(ids: string[]): void {
    if (ids.length === 0) return
    const now = new Date().toISOString()
    this.db
      .prepare(`UPDATE questions SET last_used_at = ? WHERE id IN (${placeholders(ids.length)})`)
      .run(now, ...ids)
  }

  createSession(input: StartSessionInput, questions: Question[]): PracticeSession {
    const id = randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO sessions (id, topics_json, question_ids_json, mode, created_at, total, correct)
         VALUES (?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        id,
        JSON.stringify(input.topicIds),
        JSON.stringify(questions.map((question) => question.id)),
        input.questionIds ? 'review' : 'practice',
        now,
        questions.length
      )

    return {
      id,
      topics: input.topicIds,
      questions,
      createdAt: now,
      mode: input.questionIds ? 'review' : 'practice',
      requestedCount: input.count
    }
  }

  recordAttempt(input: {
    sessionId: string
    question: Question
    userAnswer: string
    correct: boolean
  }): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO attempts (
           id, session_id, question_id, question_version, user_answer, is_correct, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        randomUUID(),
        input.sessionId,
        input.question.id,
        input.question.version,
        input.userAnswer,
        input.correct ? 1 : 0,
        new Date().toISOString()
      )

    this.db
      .prepare('UPDATE sessions SET correct = (SELECT COUNT(*) FROM attempts WHERE session_id = ? AND is_correct = 1) WHERE id = ?')
      .run(input.sessionId, input.sessionId)
  }

  finishSession(sessionId: string): SessionResult {
    const session = this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId) as
      | SessionRow
      | undefined
    if (!session) throw new AppError('SESSION_NOT_FOUND', '练习记录不存在')

    const aggregate = this.db
      .prepare(
        `SELECT COUNT(*) AS answered, COALESCE(SUM(is_correct), 0) AS correct
         FROM attempts WHERE session_id = ?`
      )
      .get(sessionId) as unknown as AttemptAggregate

    const weakRows = this.db
      .prepare(
        `SELECT q.topic_id, COUNT(a.id) AS attempts, COALESCE(SUM(a.is_correct), 0) AS correct
         FROM attempts a
         JOIN questions q ON q.id = a.question_id
         WHERE a.session_id = ?
         GROUP BY q.topic_id
         ORDER BY (CAST(COALESCE(SUM(a.is_correct), 0) AS REAL) / COUNT(a.id)) ASC`
      )
      .all(sessionId) as unknown as TopicAggregate[]

    const weakTopics: TopicStat[] = weakRows.map((row) => ({
      topicId: row.topic_id,
      attempts: row.attempts,
      correct: row.correct,
      accuracy: accuracyOf(row.correct, row.attempts)
    }))

    const completedAt = new Date().toISOString()
    this.db
      .prepare('UPDATE sessions SET completed_at = ?, total = ?, correct = ? WHERE id = ?')
      .run(completedAt, session.total, aggregate.correct, sessionId)

    const durationMs = Math.max(0, Date.now() - new Date(session.created_at).getTime())
    return {
      sessionId,
      total: session.total,
      answered: aggregate.answered,
      correct: aggregate.correct,
      accuracy: accuracyOf(aggregate.correct, session.total),
      durationMs,
      weakTopics
    }
  }

  listSessions(limit = 20): SessionSummary[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM sessions
         WHERE completed_at IS NOT NULL
         ORDER BY completed_at DESC
         LIMIT ?`
      )
      .all(Math.min(100, Math.max(1, Math.trunc(limit)))) as unknown as SessionRow[]

    return rows.map((row) => ({
      id: row.id,
      topics: parseJson<string[]>(row.topics_json, []),
      createdAt: row.created_at,
      completedAt: row.completed_at,
      total: row.total,
      correct: row.correct,
      accuracy: accuracyOf(row.correct, row.total)
    }))
  }

  getWrongQuestions(limit = 100): WrongQuestion[] {
    const rows = this.db
      .prepare(
        `WITH latest AS (
           SELECT question_id, user_answer, is_correct, created_at,
             ROW_NUMBER() OVER (PARTITION BY question_id ORDER BY created_at DESC, rowid DESC) AS rn
           FROM attempts
         )
         SELECT q.*, l.user_answer AS last_user_answer, l.created_at AS last_attempt_at
         FROM latest l
         JOIN questions q ON q.id = l.question_id
         WHERE l.rn = 1 AND l.is_correct = 0 AND q.status <> 'flagged'
         ORDER BY l.created_at DESC
         LIMIT ?`
      )
      .all(Math.min(500, Math.max(1, Math.trunc(limit)))) as unknown as WrongRow[]

    return rows.map((row) => ({
      question: toQuestion(row),
      userAnswer: row.last_user_answer,
      createdAt: row.last_attempt_at
    }))
  }

  flagQuestion(questionId: string, reason: string): void {
    const question = this.getQuestion(questionId)
    if (!question) throw new AppError('QUESTION_NOT_FOUND', '题目不存在')

    const now = new Date().toISOString()
    const cleanReason = reason.trim().slice(0, 500) || '学生标记'
    this.db.prepare("UPDATE questions SET status = 'flagged', updated_at = ? WHERE id = ?").run(now, questionId)

    const updated = this.db
      .prepare("UPDATE flags SET reason = ?, created_at = ? WHERE question_id = ? AND status = 'open'")
      .run(cleanReason, now, questionId)

    if (updated.changes === 0) {
      this.db
        .prepare(
          `INSERT INTO flags (id, question_id, reason, status, created_at)
           VALUES (?, ?, ?, 'open', ?)`
        )
        .run(randomUUID(), questionId, cleanReason, now)
    }
  }

  getFlaggedQuestions(): FlaggedQuestion[] {
    const rows = this.db
      .prepare(
        `SELECT q.*, f.reason AS reason, f.created_at AS flagged_at
         FROM flags f
         JOIN questions q ON q.id = f.question_id
         WHERE f.status = 'open'
         ORDER BY f.created_at DESC`
      )
      .all() as unknown as FlaggedRow[]

    return rows.map((row) => ({
      question: toQuestion(row),
      reason: row.reason,
      flaggedAt: row.flagged_at
    }))
  }

  updateQuestion(input: QuestionUpdate): Question {
    const existing = this.getQuestion(input.id)
    if (!existing) throw new AppError('QUESTION_NOT_FOUND', '题目不存在')

    const now = new Date().toISOString()
    const options = existing.type === 'mcq' ? input.options : null
    const answerIndex = existing.type === 'mcq' ? input.answerIndex : null
    const answers = existing.type === 'fill' ? input.answers : null
    const answerJson = JSON.stringify({ answerIndex, answers })

    try {
      this.db
        .prepare(
          `UPDATE questions
           SET stem = ?, stem_key = ?, options_json = ?, answer_json = ?, explanation = ?,
               difficulty = ?, status = 'corrected', version = version + 1, updated_at = ?
           WHERE id = ?`
        )
        .run(
          input.stem.trim(),
          normalizeStemKey(input.stem),
          options ? JSON.stringify(options.map((option) => option.trim())) : null,
          answerJson,
          input.explanation.trim(),
          input.difficulty,
          now,
          input.id
        )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/UNIQUE|constraint/i.test(message)) {
        throw new AppError('DUPLICATE_QUESTION', '这个主题里已经有相同题干的题目')
      }
      throw error
    }

    this.db
      .prepare("UPDATE flags SET status = 'resolved', resolved_at = ? WHERE question_id = ? AND status = 'open'")
      .run(now, input.id)

    const updated = this.getQuestion(input.id)
    if (!updated) throw new AppError('QUESTION_NOT_FOUND', '题目不存在')
    return updated
  }

  getStats(todayStartIso: string): OverallStats {
    const totals = this.db
      .prepare('SELECT COUNT(*) AS attempts, COALESCE(SUM(is_correct), 0) AS correct FROM attempts')
      .get() as unknown as { attempts: number; correct: number }

    const wrongRow = this.db
      .prepare(
        `SELECT COUNT(*) AS count FROM (
           SELECT l.is_correct, q.status,
             ROW_NUMBER() OVER (PARTITION BY l.question_id ORDER BY l.created_at DESC, l.rowid DESC) AS rn
           FROM attempts l
           JOIN questions q ON q.id = l.question_id
         ) WHERE rn = 1 AND is_correct = 0 AND status <> 'flagged'`
      )
      .get() as unknown as { count: number }

    const flaggedRow = this.db
      .prepare("SELECT COUNT(*) AS count FROM flags WHERE status = 'open'")
      .get() as unknown as { count: number }

    const todayRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM attempts WHERE created_at >= ?')
      .get(todayStartIso) as unknown as { count: number }

    return {
      attempts: totals.attempts,
      correct: totals.correct,
      accuracy: accuracyOf(totals.correct, totals.attempts),
      wrongCount: wrongRow.count,
      flaggedCount: flaggedRow.count,
      todayAttempts: todayRow.count
    }
  }

  getTopicStats(): TopicStat[] {
    const rows = this.db
      .prepare(
        `SELECT q.topic_id, COUNT(a.id) AS attempts, COALESCE(SUM(a.is_correct), 0) AS correct
         FROM attempts a
         JOIN questions q ON q.id = a.question_id
         GROUP BY q.topic_id`
      )
      .all() as unknown as TopicAggregate[]

    return rows.map((row) => ({
      topicId: row.topic_id,
      attempts: row.attempts,
      correct: row.correct,
      accuracy: accuracyOf(row.correct, row.attempts)
    }))
  }

  exportData(): Record<string, unknown> {
    return {
      format: 'engram-grammar-gym',
      version: 1,
      exportedAt: new Date().toISOString(),
      questions: this.db.prepare('SELECT * FROM questions').all(),
      sessions: this.db.prepare('SELECT * FROM sessions').all(),
      attempts: this.db.prepare('SELECT * FROM attempts').all(),
      flags: this.db.prepare('SELECT * FROM flags').all()
    }
  }
}
