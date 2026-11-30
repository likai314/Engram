import { z } from 'zod'
import { normalizeAnswer, normalizeStemKey, stemHasBlank } from './grade'
import type { Difficulty, Question, QuestionType, QuestionUpdate } from './types'

export const gradeSchema = z.enum(['高一', '高二', '高三'])
export const difficultySchema = z.number().int().min(1).max(3)

const topicSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  grade: gradeSchema,
  difficulty: difficultySchema,
  summary: z.string().min(1),
  doc: z.string().min(1),
  tags: z.array(z.string()).default([])
})

export const grammarTreeSchema = z.object({
  version: z.number().int().min(1),
  groups: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        topics: z.array(topicSchema).min(1)
      })
    )
    .min(1)
})

export type GrammarTree = z.infer<typeof grammarTreeSchema>

const seedBaseSchema = z.object({
  id: z.string().min(1),
  topicId: z.string().min(1),
  difficulty: difficultySchema,
  stem: z.string().min(5).max(600),
  explanation: z.string().min(3).max(600)
})

export const seedQuestionSchema = z.discriminatedUnion('type', [
  seedBaseSchema.extend({
    type: z.literal('mcq'),
    options: z.array(z.string().min(1).max(200)).length(4),
    answerIndex: z.number().int().min(0).max(3)
  }),
  seedBaseSchema.extend({
    type: z.literal('fill'),
    answers: z.array(z.string().min(1).max(120)).min(1).max(5)
  })
])

export const seedFileSchema = z.object({
  version: z.number().int().min(1),
  questions: z.array(seedQuestionSchema).min(1)
})

export type SeedQuestion = z.infer<typeof seedQuestionSchema>

const generatedBaseSchema = z.object({
  difficulty: z.coerce.number().int().min(1).max(3).default(2),
  stem: z.string().min(5).max(600),
  explanation: z.string().min(3).max(600)
})

export const generatedQuestionSchema = z.discriminatedUnion('type', [
  generatedBaseSchema.extend({
    type: z.literal('mcq'),
    options: z.array(z.string().min(1).max(200)).length(4),
    answerIndex: z.coerce.number().int().min(0).max(3)
  }),
  generatedBaseSchema.extend({
    type: z.literal('fill'),
    answers: z.array(z.string().min(1).max(120)).min(1).max(5)
  })
])

export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>

export const generatedBatchSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(1).max(10)
})

export const solverMcqSchema = z.object({
  answerIndex: z.coerce.number().int().min(0).max(3)
})

export const solverFillSchema = z.object({
  answers: z.array(z.string().min(1).max(120)).min(1).max(5)
})

export const questionUpdateSchema = z
  .object({
    id: z.string().min(1),
    stem: z.string().min(5).max(600),
    options: z.array(z.string().min(1).max(200)).length(4).nullable(),
    answerIndex: z.number().int().min(0).max(3).nullable(),
    answers: z.array(z.string().min(1).max(120)).min(1).max(5).nullable(),
    explanation: z.string().min(3).max(600),
    difficulty: difficultySchema
  })
  .superRefine((value, ctx) => {
    if (value.options && value.answerIndex === null) {
      ctx.addIssue({ code: 'custom', message: '单选题必须指定正确答案' })
    }
    if (!value.options && value.answers === null) {
      ctx.addIssue({ code: 'custom', message: '填空题必须提供可接受答案' })
    }
  })

export interface QuestionValidationOptions {
  types: QuestionType[]
  difficulty: Difficulty
}

export function validateGeneratedQuestion(
  value: GeneratedQuestion,
  options: QuestionValidationOptions
): string | null {
  const blankCount = value.stem.match(/_{2,}/g)?.length ?? 0
  if (blankCount === 0) {
    return '题干缺少空格标记'
  }
  if (blankCount > 1) {
    return '题干只能有一个空格'
  }

  if (value.explanation.trim().length < 3) {
    return '解析太短'
  }

  if (value.type === 'mcq') {
    const unique = new Set(value.options.map((option) => normalizeAnswer(option)))
    if (unique.size !== 4) return '选项重复'
    if (value.options.some((option) => /以上|都不对|all of the above|none of the above/i.test(option))) {
      return '选项包含不可接受的表述'
    }
    if (value.answerIndex < 0 || value.answerIndex > 3) return '答案索引无效'
  } else {
    if (value.answers.some((answer) => !normalizeAnswer(answer))) return '答案不能为空'
    const unique = new Set(value.answers.map((answer) => normalizeAnswer(answer)))
    if (unique.size < 1) return '缺少可接受答案'
  }

  if (!options.types.includes(value.type)) {
    return '题型与请求不一致'
  }

  return null
}

export function normalizeGeneratedQuestion(
  value: GeneratedQuestion,
  topicId: string,
  options: QuestionValidationOptions,
  id: string,
  now: string
): Question {
  return {
    id,
    topicId,
    type: value.type,
    difficulty: options.difficulty,
    stem: value.stem.trim(),
    options: value.type === 'mcq' ? value.options.map((option) => option.trim()) : null,
    answerIndex: value.type === 'mcq' ? value.answerIndex : null,
    answers:
      value.type === 'fill'
        ? Array.from(new Set(value.answers.map((answer) => answer.trim()).filter(Boolean)))
        : null,
    explanation: value.explanation.trim(),
    source: 'ai',
    status: 'verified',
    version: 1,
    createdAt: now,
    updatedAt: now
  }
}

export function validateQuestionUpdate(value: QuestionUpdate): string | null {
  if (!stemHasBlank(value.stem)) return '题干必须包含 ____ 空格标记'
  if (value.explanation.trim().length < 3) return '解析不能为空'
  if (value.options) {
    if (value.answerIndex === null) return '请选择正确答案'
    const unique = new Set(value.options.map((option) => normalizeAnswer(option)))
    if (unique.size !== 4) return '四个选项不能重复'
  }
  if (!value.options && (!value.answers || value.answers.length === 0)) {
    return '填空题至少需要一个可接受答案'
  }
  return null
}

export function questionStemKey(question: Question): string {
  return normalizeStemKey(question.stem)
}
