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
  const activeProfile = db.getActiveProfile()
  const settings = getAppSettings(db, activeProfile.id)

  return {
    topics: content.groups,
    profiles: db.listProfiles(),
    activeProfileId: activeProfile.id,
    activeProfile,
    settings,
    hasApiKey: await hasApiKey(db),
    stats: db.getStats(activeProfile.id, todayStartIso()),
    topicStats: db.getTopicStats(activeProfile.id),
    recentSessions: db.listSessions(activeProfile.id, 5),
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
  const activeProfile = db.getActiveProfile()
  const settings = getAppSettings(db, activeProfile.id)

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
    const flagged = new Set(db.getOpenFlaggedQuestionIds(activeProfile.id))
    const questions = db
      .getQuestionsByIds(input.questionIds.filter((id): id is string => typeof id === 'string'))
      .filter((question) => question.status !== 'flagged' && !flagged.has(question.id))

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
      questions,
      activeProfile.id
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

    let questions = db.pickQuestions({
      topicIds: requestedTopicIds,
      types,
      difficulty,
      limit: count,
      source: 'seed',
      profileId: activeProfile.id
    })

    // Demo questions are a small fixed set. If the requested difficulty has no
    // demo items for these topics, fall back to any difficulty instead of
    // failing the whole session.
    if (questions.length === 0 && difficulty > 0) {
      questions = db.pickQuestions({
        topicIds: requestedTopicIds,
        types,
        difficulty: 0,
        limit: count,
        source: 'seed',
        profileId: activeProfile.id
      })
    }

    if (questions.length === 0) {
      throw new AppError(
        'NO_DEMO_QUESTIONS',
        '演示模式下这些主题还没有示例题。请配置 DeepSeek API Key，或换一个主题。'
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
      questions,
      activeProfile.id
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
      profileId: activeProfile.id,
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
    questions,
    activeProfile.id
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
  const profile = db.getActiveProfile()
  const question = db.getQuestion(input.questionId)
  if (!question) throw new AppError('QUESTION_NOT_FOUND', '题目不存在')

  const userAnswer = typeof input.userAnswer === 'string' ? input.userAnswer : ''
  const correct = gradeAnswer(question, userAnswer)
  db.recordAttempt({
    profileId: profile.id,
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

  handle('profiles:create', async (_event, name) => {
    if (typeof name !== 'string') throw new AppError('PROFILE_NAME_EMPTY', '账户名称不能为空')
    const db = getDb()
    const profile = db.createProfile(name)
    db.setActiveProfileId(profile.id)
    return buildBootstrap()
  })

  handle('profiles:switch', async (_event, id) => {
    if (typeof id !== 'string') throw new AppError('PROFILE_NOT_FOUND', '账户不存在')
    getDb().setActiveProfileId(id)
    return buildBootstrap()
  })

  handle('profiles:rename', async (_event, id, name) => {
    if (typeof id !== 'string') throw new AppError('PROFILE_NOT_FOUND', '账户不存在')
    if (typeof name !== 'string') throw new AppError('PROFILE_NAME_EMPTY', '账户名称不能为空')
    getDb().renameProfile(id, name)
    return buildBootstrap()
  })

  handle('profiles:remove', async (_event, id) => {
    if (typeof id !== 'string') throw new AppError('PROFILE_NOT_FOUND', '账户不存在')
    getDb().deleteProfile(id)
    return buildBootstrap()
  })

  handle('settings:save', async (_event, patch) => {
    const db = getDb()
    const profile = db.getActiveProfile()
    saveAppSettings(db, profile.id, (patch ?? {}) as Partial<AppSettings>)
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
    const db = getDb()
    return db.finishSession(sessionId, db.getActiveProfile().id)
  })

  handle('question:flag', (_event, questionId, reason) => {
    if (typeof questionId !== 'string') {
      throw new AppError('QUESTION_NOT_FOUND', '题目不存在')
    }
    const db = getDb()
    db.flagQuestion(
      db.getActiveProfile().id,
      questionId,
      typeof reason === 'string' ? reason : ''
    )
  })

  handle('questions:wrong', () => {
    const db = getDb()
    return db.getWrongQuestions(db.getActiveProfile().id)
  })

  handle('questions:flagged', () => {
    const db = getDb()
    return db.getFlaggedQuestions(db.getActiveProfile().id)
  })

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

  handle('sessions:list', () => {
    const db = getDb()
    return db.listSessions(db.getActiveProfile().id, 50)
  })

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
