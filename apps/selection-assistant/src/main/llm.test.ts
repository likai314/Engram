import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { streamCompletion } from './llm'
import type { ChatMessage } from './prompts'

let server: Server
let baseUrl: string

beforeAll(async () => {
  server = createServer((request, response) => {
    if (request.url?.includes('/bad/')) {
      response.writeHead(401, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ error: { message: 'Invalid key' } }))
      return
    }

    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive'
    })

    for (const content of ['hello', ' ', 'world']) {
      response.write(
        `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`
      )
    }
    response.write('data: [DONE]\n\n')
    response.end()
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${address.port}/v1`
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
  })
})

const messages: ChatMessage[] = [{ role: 'user', content: 'hi' }]

describe('streamCompletion', () => {
  it('streams deltas and returns the full text', async () => {
    const deltas: string[] = []
    const text = await streamCompletion(
      { baseUrl, apiKey: 'test', model: 'mock' },
      messages,
      new AbortController().signal,
      (delta) => deltas.push(delta)
    )

    expect(text).toBe('hello world')
    expect(deltas.join('')).toBe('hello world')
  })

  it('maps 401 to INVALID_API_KEY', async () => {
    await expect(
      streamCompletion(
        { baseUrl: `${baseUrl}/bad`, apiKey: 'test', model: 'mock' },
        messages,
        new AbortController().signal,
        () => undefined
      )
    ).rejects.toMatchObject({ code: 'INVALID_API_KEY' })
  })

  it('maps an already-aborted request to ABORTED', async () => {
    const controller = new AbortController()
    controller.abort()

    await expect(
      streamCompletion(
        { baseUrl, apiKey: 'test', model: 'mock' },
        messages,
        controller.signal,
        () => undefined
      )
    ).rejects.toMatchObject({ code: 'ABORTED' })
  })

  it('keeps the underlying DNS error code for diagnostics', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new TypeError('fetch failed', {
        cause: Object.assign(new Error('getaddrinfo EAI_AGAIN api.deepseek.com'), {
          code: 'EAI_AGAIN'
        })
      })
    )
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)

    try {
      await expect(
        streamCompletion(
          { baseUrl, apiKey: 'test', model: 'mock' },
          messages,
          new AbortController().signal,
          () => undefined
        )
      ).rejects.toMatchObject({ code: 'NETWORK_ERROR', message: 'EAI_AGAIN' })
      expect(warnSpy).toHaveBeenCalledWith('[llm] network error: EAI_AGAIN')
    } finally {
      fetchSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })
})
