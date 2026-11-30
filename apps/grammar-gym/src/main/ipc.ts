import { app, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  AppSettings,
  Bootstrap,
  GenerateProgress,
  PracticeSession,
  Question,
  QuestionType,
  QuestionUpdate,
  SessionResult,
  StartSessionInput,
  SubmitAnswerInput
} from '../shared/types'
import { AppError, toErrorPayload } from '../shared/errors'
import { formatCorrectAnswer, gradeAnswer } from '../shared/grade'
import { questionUpdateSchema, validateQuestionUpdate } from '../shared/validation'
import { chatCompletion } from './llm'
import { getContent, getTopicDoc } from './content'
import { ensureQuestionsForSession } from './generator'
import { getAppSettings, getApiConfig, hasApiKey, saveApiKey, saveAppSettings } from './settings'
import { getDb } from './storage'
import { getDataDir } from './paths'

type Handler<T> = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<T> | T

function handle<T>(channel: string, fn: Handler<T>): void {
  ipcMain.handle(channel, async (event, ...args) => {
    try {
      return { ok: true, data: await fn(event, ...args) }
    } catch (error) {
      const payload = toErrorPayload(error)
      console.error(`[ipc] ${channel}: ${payload.code}: ${payload.message}`)
      return { ok: false, error: payload }
    }
  })
}

function todayStartIso(): string {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  return start.toISOString()
}

async function buildBootstrap(): Promise<Bootstrap> {
  const db = getDb()
  const content = getContent()
  const settings = getAppSettings(db)

  return {
    topics: content.groups,
    settings,
    hasApiKey: await hasApiKey(db),
    stats: db.getStats(todayStartIso()),
    topicStats: db.getTopicStats(),
    recentSessions: db.listSessions(5),
    demoTopicIds: content.demoTopicIds,
    version: app.getVersion(),
    dataDir: getDataDir()
  }
}

function clampCount(value: unknown): number {
  const count = Number(value)
  if (!Number.isFinite(count)) return 10
  return Math.min(20, Math.max(1, Math.trunc(count)))
}

function normalizeDifficulty(value: unknown): 0 | 1 | 2 | 3 {
  const difficulty = Number(value)
  if (difficulty === 1 || difficulty === 2 || difficulty === 3) return difficulty
  return 0
}

function normalizeTypes(value: unknown): QuestionType[] {
  if (!Array.isArray(value)) return ['mcq', 'fill']
  const types = value.filter((item): item is QuestionType => item === 'mcq' || item === 'fill')
  return types.length > 0 ? Array.from(new Set(types)) : ['mcq', 'fill']
}

function uniqueTopicIds(questions: Question[]): string[] {
  return Array.from(new Set(questions.map((question) => question.topicId)))
}

async function startSession(event: IpcMainInvokeEvent, rawInput: unknown): Promise<PracticeSession> {
  const input = (rawInput ?? {}) as Partial<StartSessionInput>
  const db = getDb()
  const content = getContent()
  const settings = getAppSettings(db)

  const requestedTopicIds = Array.isArray(input.topicIds)
    ? input.topicIds.filter(
        (id): id is string =>
          typeof id === 'string' && Boolean(content.topicsById.get(id)?.available)
      )
    : []

  const count = clampCount(input.count)
  const difficulty = normalizeDifficulty(input.difficulty)
  const types = normalizeTypes(input.types)

  if (Array.isArray(input.questionIds) && input.questionIds.length > 0) {
    const questions = db
      .getQuestionsByIds(input.questionIds.filter((id): id is string => typeof id === 'string'))
      .filter((question) => question.status !== 'flagged')

    if (questions.length === 0) {
      throw new AppError('NO_QUESTIONS', '这些题目已不可用')
    }

    const session = db.createSession(
      {
        topicIds: uniqueTopicIds(questions),
        count: questions.length,
        difficulty: 0,
        types,
        questionIds: questions.map((question) => question.id)
      },
      questions
    )
    db.markQuestionsUsed(questions.map((question) => question.id))
    return session
  }

  if (requestedTopicIds.length === 0) {
    throw new AppError('NO_TOPICS', '请至少选择一个可用主题')
  }

  if (settings.useMock) {
    event.sender.send('session:progress', {
      phase: 'checking',
      message: '正在读取演示题…',
      current: 0,
      total: count
    } satisfies GenerateProgress)

    const questions = db.pickQuestions({
      topicIds: requestedTopicIds,
      types,
      difficulty,
      limit: count,
      source: 'seed'
    })

    if (questions.length === 0) {
      throw new AppError(
        'NO_DEMO_QUESTIONS',
        '演示模式下这些主题没有示例题。请配置 DeepSeek API Key，或换一个有演示题的主题。'
      )
    }

    event.sender.send('session:progress', {
      phase: 'done',
      message: '演示题准备完成',
      current: questions.length,
      total: count
    } satisfies GenerateProgress)

    const session = db.createSession(
      {
        topicIds: uniqueTopicIds(questions),
        count: questions.length,
        difficulty,
        types
      },
      questions
    )
    db.markQuestionsUsed(questions.map((question) => question.id))
    return session
  }

  const apiConfig = await getApiConfig(db)
  const onProgress = (progress: GenerateProgress): void => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('session:progress', progress)
    }
  }

  const questions = await ensureQuestionsForSession(
    {
      db,
      content,
      apiConfig,
      onProgress
    },
    requestedTopicIds,
    count,
    difficulty,
    types
  )

  const session = db.createSession(
    {
      topicIds: uniqueTopicIds(questions),
      count: questions.length,
      difficulty,
      types
    },
    questions
  )
  db.markQuestionsUsed(questions.map((question) => question.id))
  return session
}

function submitAnswer(rawInput: unknown): {
  correct: boolean
  correctAnswer: string
  explanation: string
} {
  const input = (rawInput ?? {}) as Partial<SubmitAnswerInput>
  if (!input.sessionId || !input.questionId) {
    throw new AppError('INVALID_ANSWER', '缺少练习或题目信息')
  }

  const db = getDb()
  const question = db.getQuestion(input.questionId)
  if (!question) throw new AppError('QUESTION_NOT_FOUND', '题目不存在')

  const userAnswer = typeof input.userAnswer === 'string' ? input.userAnswer : ''
  const correct = gradeAnswer(question, userAnswer)
  db.recordAttempt({
    sessionId: input.sessionId,
    question,
    userAnswer,
    correct
  })

  return {
    correct,
    correctAnswer: formatCorrectAnswer(question),
    explanation: question.explanation
  }
}

export function registerIpc(): void {
  handle('app:bootstrap', () => buildBootstrap())

  handle('settings:save', async (_event, patch) => {
    saveAppSettings(getDb(), (patch ?? {}) as Partial<AppSettings>)
    return buildBootstrap()
  })

  handle('settings:apiKey', async (_event, key) => {
    const value = typeof key === 'string' ? key : null
    await saveApiKey(getDb(), value)
    return buildBootstrap()
  })

  handle('settings:test', async () => {
    const db = getDb()
    const config = await getApiConfig(db)
    await chatCompletion(
      config,
      [
        { role: 'system', content: '只回复 OK。' },
        { role: 'user', content: 'ping' }
      ],
      { temperature: 0, json: false, timeoutMs: 30_000 }
    )
    return { model: config.model }
  })

  handle('session:start', (event, rawInput) => startSession(event, rawInput))

  handle('session:answer', (_event, rawInput) => submitAnswer(rawInput))

  handle('session:finish', (_event, sessionId): SessionResult => {
    if (typeof sessionId !== 'string' || !sessionId) {
      throw new AppError('SESSION_NOT_FOUND', '练习记录不存在')
    }
    return getDb().finishSession(sessionId)
  })

  handle('question:flag', (_event, questionId, reason) => {
    if (typeof questionId !== 'string') {
      throw new AppError('QUESTION_NOT_FOUND', '题目不存在')
    }
    getDb().flagQuestion(questionId, typeof reason === 'string' ? reason : '')
  })

  handle('questions:wrong', () => getDb().getWrongQuestions())

  handle('questions:flagged', () => getDb().getFlaggedQuestions())

  handle('question:update', (_event, rawInput) => {
    const parsed = questionUpdateSchema.safeParse(rawInput)
    if (!parsed.success) {
      throw new AppError('INVALID_QUESTION_UPDATE', `题目格式不正确：${parsed.error.message}`)
    }
    const input = parsed.data as QuestionUpdate
    const validationError = validateQuestionUpdate(input)
    if (validationError) {
      throw new AppError('INVALID_QUESTION_UPDATE', validationError)
    }
    return getDb().updateQuestion(input)
  })

  handle('content:topicDoc', (_event, topicId) => {
    if (typeof topicId !== 'string') {
      throw new AppError('TOPIC_DOC_NOT_FOUND', '主题不存在')
    }
    return getTopicDoc(topicId)
  })

  handle('sessions:list', () => getDb().listSessions(50))

  handle('data:export', async () => {
    const date = new Date().toISOString().slice(0, 10)
    const result = await dialog.showSaveDialog({
      title: '导出 Grammar Gym 数据',
      defaultPath: join(app.getPath('documents'), `grammar-gym-backup-${date}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })

    if (result.canceled || !result.filePath) return null
    await writeFile(result.filePath, JSON.stringify(getDb().exportData(), null, 2), 'utf8')
    return { path: result.filePath }
  })

  handle('app:openDataDir', async () => {
    const error = await shell.openPath(getDataDir())
    if (error) throw new AppError('OPEN_DIR_FAILED', error)
  })
}
