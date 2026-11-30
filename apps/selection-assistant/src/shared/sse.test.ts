import { describe, expect, it } from 'vitest'
import { extractDelta, SseParser } from './sse'

function event(content: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
}

describe('extractDelta', () => {
  it('reads delta content', () => {
    expect(extractDelta({ choices: [{ delta: { content: 'hi' } }] })).toBe('hi')
  })

  it('reads message content', () => {
    expect(extractDelta({ choices: [{ message: { content: 'hi' } }] })).toBe('hi')
  })

  it('returns null for malformed payloads', () => {
    expect(extractDelta({})).toBeNull()
    expect(extractDelta(null)).toBeNull()
    expect(extractDelta({ choices: [] })).toBeNull()
  })
})

describe('SseParser', () => {
  it('joins split chunks', () => {
    const parser = new SseParser()
    const output: string[] = []

    const first = parser.push('data: {"choices":[{"delta":{"content":"he')
    const second = parser.push('llo"}}]}\n\n' + event(' world'))
    output.push(...first)
    output.push(...second)
    output.push(...parser.flush())

    expect(output.join('')).toBe('hello world')
  })

  it('ignores DONE, comments and malformed events', () => {
    const parser = new SseParser()
    const output = parser.push(
      ': keep-alive\n\n' + event('a') + 'data: [DONE]\n\n' + 'data: {bad json}\n\n' + event('b')
    )

    expect(output.join('')).toBe('ab')
  })

  it('handles CRLF lines', () => {
    const parser = new SseParser()
    const payload = event('hello').replace(/\n/g, '\r\n')
    expect(parser.push(payload)).toEqual(['hello'])
  })
})
