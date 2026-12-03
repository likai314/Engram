import { randomUUID } from 'node:crypto'
import type {
  Difficulty,
  GenerateProgress,
  Question,
  QuestionType,
  Topic
} from '../shared/types'
import { AppError } from '../shared/errors'
import { normalizeAnswer, normalizeStemKey } from '../shared/grade'
import {
  generatedBatchSchema,
  normalizeGeneratedQuestion,
  solverFillSchema,
  solverMcqSchema,
  validateGeneratedQuestion,
  type GeneratedQuestion
} from '../shared/validation'
import { chatJson, type ChatMessage } from './llm'
import type { ApiConfig } from './settings'
import type { ContentBundle } from './content'
import type { GrammarDb } from './db'

export interface GenerationContext {
  db: GrammarDb
  content: ContentBundle
  apiConfig: ApiConfig
  profileId: string
  onProgress?: (progress: GenerateProgress) => void
}

function difficultyLabel(difficulty: number): string {
  if (difficulty === 1) return '基础（1）'
  if (difficulty === 2) return '中等（2）'
  if (difficulty === 3) return '较难（3）'
  return '混合（基础、中等、较难各一些）'
}

function typeLabel(types: QuestionType[]): string {
  if (types.length === 2) return '单选题和词形填空题混合，尽量各占一半'
  return types[0] === 'mcq' ? '单选题' : '词形填空题'
}

export function buildGeneratorPrompt(
  topic: Topic,
  doc: string,
  count: number,
  types: QuestionType[],
  difficulty: number
): ChatMessage[] {
  const system =
    '你是一位经验丰富的北京高中英语教师和命题人。你只输出合法 JSON，不输出 Markdown 代码块或额外解释。'

  const user = `请为高中生编写 ${count} 道英语语法练习题。

主题：${topic.name}
学段：${topic.grade}
难度：${difficultyLabel(difficulty)}
题型：${typeLabel(types)}

语法规则卡：
${doc.slice(0, 6000)}

命题要求：
1. 所有题目必须考查“${topic.name}”这个主题，语境适合高中生。
2. 单选题：4 个选项，只有 1 个正确答案；干扰项要对应中国学生的常见错误；选项形式要平行；不要出现“以上都对/都不对”。
3. 词形填空题：题干用 ____ 表示空格，括号内给出提示词；答案必须是提示词的正确形式，可以是一个词或包含助动词的短语；提供 1—3 个可接受答案。
4. 每题解析用中文，1—3 句，说明规则和答案依据。
5. 不要抄袭教材、真题或已有题目；不要使用真实人名或敏感信息。
6. 题目之间不要重复，题干语境要有变化。
7. 只输出 JSON，格式如下：

{"questions":[
  {"type":"mcq","difficulty":2,"stem":"The bridge ____ in 2010 is still in good condition.","options":["built","building","to build","having built"],"answerIndex":0,"explanation":"bridge 与 build 是被动关系，用过去分词 built 作定语。"},
  {"type":"fill","difficulty":2,"stem":"____ (see) from the top of the hill, the city looks beautiful.","answers":["Seen"],"explanation":"city 与 see 是被动关系，用过去分词 Seen 作状语。"}
]}`

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ]
}

export function buildSolverPrompt(question: Question): string {
  if (question.type === 'mcq') {
    const options = (question.options ?? [])
      .map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`)
      .join('\n')
    return `请独立完成下面的高中英语语法单选题。不要参考任何答案，只输出 JSON。

题干：${question.stem}

选项：
${options}

输出格式：{"answerIndex": 0}`
  }

  return `请独立完成下面的高中英语词形填空题。不要参考任何答案，只输出 JSON。

题干：${question.stem}

输出格式：{"answers": ["正确答案"]}`
}

async function verifyQuestion(config: ApiConfig, question: Question): Promise<boolean> {
  try {
    const raw = await chatJson(
      config,
      [
        {
          role: 'system',
          content: '你是一位严谨的高中英语老师。只输出 JSON，不解释。'
        },
        { role: 'user', content: buildSolverPrompt(question) }
      ],
      { temperature: 0, json: true, timeoutMs: 60_000 }
    )

    if (question.type === 'mcq') {
      const parsed = solverMcqSchema.safeParse(raw)
      return parsed.success && parsed.data.answerIndex === question.answerIndex
    }

    const parsed = solverFillSchema.safeParse(raw)
    if (!parsed.success) return false
    const accepted = new Set((question.answers ?? []).map((answer) => normalizeAnswer(answer)))
    return parsed.data.answers.some((answer) => accepted.has(normalizeAnswer(answer)))
  } catch (error) {
    console.warn('[generator] verification failed', error)
    return false
  }
}

async function generateBatchForTopic(
  ctx: GenerationContext,
  topic: Topic,
  doc: string,
  count: number,
  types: QuestionType[],
  difficulty: number
): Promise<Question[]> {
  ctx.onProgress?.({
    phase: 'generating',
    message: `正在生成「${topic.name}」题目…`,
    current: 0,
    total: count
  })

  const raw = await chatJson(
    ctx.apiConfig,
    buildGeneratorPrompt(topic, doc, count, types, difficulty),
    { temperature: 0.7, json: true, timeoutMs: 120_000 }
  )

  const batch = generatedBatchSchema.safeParse(raw)
  if (!batch.success) {
    throw new AppError('INVALID_GENERATION', `生成的题目格式不正确：${batch.error.message}`)
  }

  const now = new Date().toISOString()
  const seenStems = new Set<string>()
  const candidates: Question[] = []

  for (const value of batch.data.questions as GeneratedQuestion[]) {
    const validationError = validateGeneratedQuestion(value, { types, difficulty: difficulty as Difficulty })
    if (validationError) {
      console.warn('[generator] rejected question', validationError)
      continue
    }

    const stemKey = normalizeStemKey(value.stem)
    if (seenStems.has(stemKey)) continue
    seenStems.add(stemKey)

    if (ctx.db.hasStem(topic.id, value.stem)) continue

    const resolvedDifficulty = (difficulty === 0 ? value.difficulty : difficulty) as Difficulty
    candidates.push(
      normalizeGeneratedQuestion(
        value,
        topic.id,
        { types, difficulty: resolvedDifficulty },
        randomUUID(),
        now
      )
    )
  }

  if (candidates.length === 0) return []

  ctx.onProgress?.({
    phase: 'verifying',
    message: `正在校验「${topic.name}」的答案…`,
    current: 0,
    total: candidates.length
  })

  const checks = await Promise.all(candidates.map((question) => verifyQuestion(ctx.apiConfig, question)))
  const verified = candidates.filter((_, index) => checks[index])

  if (verified.length === 0) {
    ctx.onProgress?.({
      phase: 'verifying',
      message: '这批题没有通过严格校验，正在重试…',
      current: 0,
      total: candidates.length
    })
    return []
  }

  ctx.onProgress?.({
    phase: 'saving',
    message: `已通过校验 ${verified.length} 题，正在保存…`,
    current: verified.length,
    total: candidates.length
  })

  const saved: Question[] = []
  ctx.db.insertQuestions(verified)
  for (const question of verified) {
    const stored = ctx.db.getQuestion(question.id)
    if (stored) saved.push(stored)
  }
  return saved
}

async function generateForTopic(
  ctx: GenerationContext,
  topic: Topic,
  need: number,
  types: QuestionType[],
  difficulty: number
): Promise<Question[]> {
  const doc = ctx.content.docs.get(topic.id)
  if (!doc) {
    throw new AppError('TOPIC_DOC_NOT_FOUND', `「${topic.name}」还没有规则卡，暂时无法生成题目`)
  }

  const collected: Question[] = []
  for (let attempt = 0; attempt < 2 && collected.length < need; attempt += 1) {
    const batchCount = Math.max(3, Math.min(8, need - collected.length + 2))
    try {
      const batch = await generateBatchForTopic(ctx, topic, doc, batchCount, types, difficulty)
      collected.push(...batch)
    } catch (error) {
      if (error instanceof AppError && error.code === 'INVALID_GENERATION') {
        console.warn('[generator] invalid generation, retrying', error.message)
        continue
      }
      throw error
    }
  }

  return collected
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

export async function ensureQuestionsForSession(
  ctx: GenerationContext,
  topicIds: string[],
  count: number,
  difficulty: number,
  types: QuestionType[]
): Promise<Question[]> {
  const perTopicTarget = Math.max(2, Math.ceil(count / topicIds.length))
  const selected: Question[] = []
  const seen = new Set<string>()

  const add = (questions: Question[]): void => {
    for (const question of questions) {
      if (seen.has(question.id)) continue
      seen.add(question.id)
      selected.push(question)
    }
  }

  for (let index = 0; index < topicIds.length; index += 1) {
    const topic = ctx.content.topicsById.get(topicIds[index])
    if (!topic) continue

    ctx.onProgress?.({
      phase: 'checking',
      message: `检查「${topic.name}」的本地题目…`,
      current: index,
      total: topicIds.length
    })

    // Reuse only questions that were generated and independently verified.
    const cached = ctx.db.pickQuestions({
      topicIds: [topic.id],
      types,
      difficulty,
      limit: perTopicTarget,
      profileId: ctx.profileId
    })
    add(cached)

    const need = perTopicTarget - cached.length
    if (need > 0) {
      const generated = await generateForTopic(ctx, topic, need + 1, types, difficulty)
      add(generated)
    }
  }

  if (selected.length < count) {
    const extra = ctx.db.pickQuestions({
      topicIds,
      types,
      difficulty,
      limit: count - selected.length,
      excludeIds: Array.from(seen),
      profileId: ctx.profileId
    })
    add(extra)
  }

  const result = shuffle(selected).slice(0, count)
  if (result.length === 0) {
    throw new AppError(
      'GENERATION_FAILED',
      '本次没有生成足够多的合格题目。可以重试或换一个主题；如果连续失败，请检查 API Key 和模型设置。'
    )
  }

  ctx.onProgress?.({
    phase: 'done',
    message: '题目准备完成',
    current: result.length,
    total: count
  })

  return result
}
