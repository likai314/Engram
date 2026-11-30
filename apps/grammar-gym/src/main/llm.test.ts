import { describe, expect, it } from 'vitest'
import { extractJson } from './llm'

describe('extractJson', () => {
  it('parses plain JSON', () => {
    expect(extractJson('{"questions":[]}')).toEqual({ questions: [] })
  })

  it('parses fenced JSON', () => {
    expect(extractJson('```json\n{"answerIndex": 2}\n```')).toEqual({ answerIndex: 2 })
  })

  it('parses JSON surrounded by commentary', () => {
    expect(extractJson('Here is the result:\n{"answers":["went"]}\nDone.')).toEqual({
      answers: ['went']
    })
  })

  it('parses a top-level array', () => {
    expect(extractJson('[{"id":1}]')).toEqual([{ id: 1 }])
  })

  it('throws on invalid content', () => {
    expect(() => extractJson('not json')).toThrow('模型返回的内容不是有效 JSON')
  })
})
