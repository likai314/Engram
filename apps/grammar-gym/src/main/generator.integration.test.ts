import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Topic } from '../shared/types'
import type { ContentBundle } from './content'
import { GrammarDb } from './db'
import { ensureQuestionsForSession } from './generator'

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

const generated = [
  {
    type: 'mcq',
    difficulty: 2,
    stem: 'The book ____ I bought is interesting.',
    options: ['who', 'which', 'where', 'when'],
    answerIndex: 1,
    explanation: '先行词是物，关系词作宾语，用 which。'
  },
  {
    type: 'mcq',
    difficulty: 2,
    stem: 'The girl ____ won the prize is my sister.',
    options: ['who', 'which', 'where', 'when'],
    answerIndex: 0,
    explanation: '先行词是人，关系词作主语，用 who。'
  },
  {
    type: 'mcq',
    difficulty: 2,
    stem: 'This is the house ____ we lived last year.',
    options: ['which', 'where', 'when', 'whose'],
    answerIndex: 1,
    explanation: '先行词是地点，从句缺地点状语，用 where。'
  },
  {
    type: 'mcq',
    difficulty: 2,
    stem: 'I remember the day ____ we met.',
    options: ['which', 'when', 'where', 'who'],
    answerIndex: 1,
    explanation: '先行词是时间，从句缺时间状语，用 when。'
  },
  {
    type: 'mcq',
    difficulty: 2,
    stem: 'The man ____ car was stolen called the police.',
    options: ['who', 'whose', 'which', 'where'],
    answerIndex: 1,
    explanation: 'whose 表示所属关系，作 car 的定语。'
  }
]

const content: ContentBundle = {
  groups: [{ id: 'clauses', name: '从句', topics: [topic] }],
  topicsById: new Map([[topic.id, topic]]),
  docs: new Map([[topic.id, '# 定语从句\n\n关系代词 who/which/that；关系副词 when/where/why。']]),
  seeds: [],
  demoTopicIds: []
}

let server: Server
let baseUrl = ''
let directory = ''
let db: GrammarDb
let solverOffset = 0

beforeEach(async () => {
  solverOffset = 0
  server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      const payload = JSON.parse(body) as {
        messages?: Array<{ role: string; content: string }>
      }
      const user = payload.messages?.find((message) => message.role === 'user')?.content ?? ''

      let contentText: string
      if (user.includes('请为高中生编写')) {
        contentText = JSON.stringify({ questions: generated })
      } else {
        const matched = generated.find((question) => user.includes(question.stem))
        const answerIndex =
          matched === undefined ? 0 : (matched.answerIndex + solverOffset + 4) % 4
        contentText = JSON.stringify({ answerIndex })
      }

      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ choices: [{ message: { content: contentText } }] }))
    })
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('mock server has no port')
  baseUrl = `http://127.0.0.1:${address.port}/v1`

  directory = mkdtempSync(join(tmpdir(), 'grammar-gym-generator-'))
  db = new GrammarDb(join(directory, 'test.db'))
})

afterEach(async () => {
  db.close()
  rmSync(directory, { recursive: true, force: true })
  await new Promise<void>((resolve) => server.close(() => resolve()))
})

describe('AI generation pipeline', () => {
  it(
    'generates, independently verifies, saves and returns questions',
    async () => {
      const progress: string[] = []
      const result = await ensureQuestionsForSession(
        {
          db,
          content,
          apiConfig: { baseUrl, model: 'mock', apiKey: 'test' },
          profileId: db.getActiveProfile().id,
          onProgress: (item) => progress.push(item.phase)
        },
        [topic.id],
        3,
        2,
        ['mcq']
      )

      expect(result).toHaveLength(3)
      expect(result.every((question) => question.topicId === topic.id)).toBe(true)
      expect(result.every((question) => question.source === 'ai')).toBe(true)
      expect(progress).toContain('generating')
      expect(progress).toContain('verifying')
      expect(progress).toContain('done')
      expect(
        db.pickQuestions({
          topicIds: [topic.id],
          types: ['mcq'],
          difficulty: 2,
          limit: 10,
          profileId: db.getActiveProfile().id
        }).length
      ).toBeGreaterThanOrEqual(3)
    },
    15000
  )

  it(
    'discards questions when the independent solver disagrees',
    async () => {
      solverOffset = 1
      await expect(
        ensureQuestionsForSession(
          {
            db,
            content,
            apiConfig: { baseUrl, model: 'mock', apiKey: 'test' },
            profileId: db.getActiveProfile().id
          },
          [topic.id],
          3,
          2,
          ['mcq']
        )
      ).rejects.toThrow('本次没有生成足够多的合格题目')
    },
    15000
  )
})
