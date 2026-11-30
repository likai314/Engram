import { describe, expect, it } from 'vitest'
import type { Question, Topic } from '../shared/types'
import { buildGeneratorPrompt, buildSolverPrompt } from './generator'

const topic: Topic = {
  id: 'clauses.relative',
  name: '定语从句',
  grade: '高一',
  difficulty: 2,
  summary: '关系代词与关系副词',
  doc: 'topics/clauses.relative.md',
  tags: ['从句'],
  available: true
}

const question: Question = {
  id: 'q1',
  topicId: topic.id,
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
  updatedAt: '2026-01-01T00:00:00.000Z'
}

describe('generator prompts', () => {
  it('includes the topic, rule card, count and type mix', () => {
    const messages = buildGeneratorPrompt(topic, '关系代词 who/which/that。', 5, ['mcq', 'fill'], 2)
    const userMessage = messages[1].content
    expect(userMessage).toContain('定语从句')
    expect(userMessage).toContain('关系代词 who/which/that。')
    expect(userMessage).toContain('5 道')
    expect(userMessage).toContain('单选题和词形填空题混合')
  })

  it('builds an independent solver prompt with options', () => {
    const prompt = buildSolverPrompt(question)
    expect(prompt).toContain('The book ____ I bought is interesting.')
    expect(prompt).toContain('B. which')
    expect(prompt).toContain('answerIndex')
  })

  it('builds a fill solver prompt', () => {
    const fill: Question = {
      ...question,
      type: 'fill',
      options: null,
      answerIndex: null,
      answers: ['which'],
      stem: 'The book ____ I bought is interesting.'
    }
    const prompt = buildSolverPrompt(fill)
    expect(prompt).toContain('词形填空')
    expect(prompt).toContain('answers')
  })
})
