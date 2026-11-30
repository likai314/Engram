import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { GeneratedQuestion } from './validation'
import {
  generatedBatchSchema,
  grammarTreeSchema,
  questionUpdateSchema,
  seedFileSchema,
  validateGeneratedQuestion
} from './validation'

const contentDir = join(process.cwd(), 'content')

describe('content files', () => {
  it('parses the grammar tree', () => {
    const parsed = grammarTreeSchema.safeParse(
      JSON.parse(readFileSync(join(contentDir, 'grammar-tree.json'), 'utf8'))
    )
    expect(parsed.success).toBe(true)
  })

  it('parses the seed bank', () => {
    const parsed = seedFileSchema.safeParse(
      JSON.parse(readFileSync(join(contentDir, 'questions', 'seed.json'), 'utf8'))
    )
    expect(parsed.success).toBe(true)
  })

  it('links every seed question to an existing topic and rule card', () => {
    const tree = grammarTreeSchema.parse(
      JSON.parse(readFileSync(join(contentDir, 'grammar-tree.json'), 'utf8'))
    )
    const seeds = seedFileSchema.parse(
      JSON.parse(readFileSync(join(contentDir, 'questions', 'seed.json'), 'utf8'))
    )
    const topics = new Map(
      tree.groups.flatMap((group) => group.topics.map((topic) => [topic.id, topic] as const))
    )

    for (const seed of seeds.questions) {
      const topic = topics.get(seed.topicId)
      expect(topic, `missing topic ${seed.topicId}`).toBeTruthy()
      expect(existsSync(join(contentDir, topic?.doc ?? '')), `missing doc ${topic?.doc}`).toBe(true)
    }
  })

  it('gives every topic both question types in the demo bank', () => {
    const tree = grammarTreeSchema.parse(
      JSON.parse(readFileSync(join(contentDir, 'grammar-tree.json'), 'utf8'))
    )
    const seeds = seedFileSchema.parse(
      JSON.parse(readFileSync(join(contentDir, 'questions', 'seed.json'), 'utf8'))
    )
    const topics = tree.groups.flatMap((group) => group.topics)

    for (const topic of topics) {
      const items = seeds.questions.filter((question) => question.topicId === topic.id)
      expect(items.length, `missing demo questions for ${topic.id}`).toBeGreaterThan(0)
      expect(
        items.some((question) => question.type === 'mcq'),
        `missing mcq for ${topic.id}`
      ).toBe(true)
      expect(
        items.some((question) => question.type === 'fill'),
        `missing fill for ${topic.id}`
      ).toBe(true)
    }
  })
})

describe('generated questions', () => {
  const mcq: GeneratedQuestion = {
    type: 'mcq',
    difficulty: 2,
    stem: 'The bridge ____ in 2010 is still in good condition.',
    options: ['built', 'building', 'to build', 'having built'],
    answerIndex: 0,
    explanation: 'bridge 与 build 是被动关系，用过去分词作定语。'
  }

  const fill: GeneratedQuestion = {
    type: 'fill',
    difficulty: 2,
    stem: '____ (see) from the hill, the city looks beautiful.',
    answers: ['Seen'],
    explanation: 'city 与 see 是被动关系，用过去分词作状语。'
  }

  it('accepts a valid batch with both question types', () => {
    const parsed = generatedBatchSchema.safeParse({ questions: [mcq, fill] })
    expect(parsed.success).toBe(true)
  })

  it('rejects a question without a blank', () => {
    const error = validateGeneratedQuestion(
      { ...mcq, stem: 'The bridge is old.' },
      { types: ['mcq', 'fill'], difficulty: 2 }
    )
    expect(error).toBe('题干缺少空格标记')
  })

  it('rejects more than one blank', () => {
    const error = validateGeneratedQuestion(
      { ...mcq, stem: 'The book ____ I bought ____ is interesting.' },
      { types: ['mcq', 'fill'], difficulty: 2 }
    )
    expect(error).toBe('题干只能有一个空格')
  })

  it('rejects duplicate options', () => {
    const error = validateGeneratedQuestion(
      { ...mcq, options: ['built', 'built', 'to build', 'having built'] },
      { types: ['mcq', 'fill'], difficulty: 2 }
    )
    expect(error).toBe('选项重复')
  })

  it('rejects a type that was not requested', () => {
    const error = validateGeneratedQuestion(mcq, { types: ['fill'], difficulty: 2 })
    expect(error).toBe('题型与请求不一致')
  })
})

describe('question updates', () => {
  it('requires a correct answer for multiple choice', () => {
    const parsed = questionUpdateSchema.safeParse({
      id: 'q1',
      stem: 'He ____ home.',
      options: ['go', 'goes', 'going', 'gone'],
      answerIndex: null,
      answers: null,
      explanation: '一般现在时。',
      difficulty: 1
    })
    expect(parsed.success).toBe(false)
  })

  it('accepts a fill update with answers', () => {
    const parsed = questionUpdateSchema.safeParse({
      id: 'q1',
      stem: 'He ____ (go) home.',
      options: null,
      answerIndex: null,
      answers: ['goes'],
      explanation: '一般现在时。',
      difficulty: 1
    })
    expect(parsed.success).toBe(true)
  })
})
