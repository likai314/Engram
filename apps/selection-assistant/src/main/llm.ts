import { SseParser } from '../shared/sse'
import type { ChatMessage } from './prompts'
import { AppError } from './errors'

const TIMEOUT_MS = 120_000

export interface LlmConfig {
  baseUrl: string
  apiKey: string
  model: string
}

export function chatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '')
  if (!trimmed) throw new AppError('INVALID_BASE_URL', 'Base URL is empty')
  if (/\/chat\/completions$/.test(trimmed)) return trimmed
  return `${trimmed}/chat/completions`
}

function statusCode(status: number): string {
  if (status === 401) return 'INVALID_API_KEY'
  if (status === 403) return 'FORBIDDEN'
  if (status === 404) return 'NOT_FOUND'
  if (status === 408) return 'TIMEOUT'
  if (status === 429) return 'RATE_LIMITED'
  if (status >= 500) return 'UPSTREAM_ERROR'
  return 'API_ERROR'
}

function truncate(value: string, max = 400): string {
  return value.length > max ? `${value.slice(0, max)}…` : value
}

function networkDetail(error: TypeError): string {
  const cause = error.cause
  if (cause && typeof cause === 'object') {
    const record = cause as { code?: unknown; message?: unknown }
    if (typeof record.code === 'string' && record.code) return record.code
    if (typeof record.message === 'string' && record.message) return record.message
  }
  return error.message
}

export async function streamCompletion(
  config: LlmConfig,
  messages: ChatMessage[],
  signal: AbortSignal,
  onDelta: (delta: string) => void
): Promise<string> {
  if (!config.apiKey) throw new AppError('NO_API_KEY', 'No API key configured')
  if (!config.model) throw new AppError('NO_MODEL', 'No model configured')

  const url = chatCompletionsUrl(config.baseUrl)
  const timeoutController = new AbortController()
  let timedOut = false
  const timeoutId = setTimeout(() => {
    timedOut = true
    timeoutController.abort()
  }, TIMEOUT_MS)

  const combinedSignal = AbortSignal.any([signal, timeoutController.signal])

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        stream: true
      }),
      signal: combinedSignal
    })

    if (!response.ok) {
      const body = await response.text().catch(() => '')
      throw new AppError(
        statusCode(response.status),
        truncate(body) || `The API returned HTTP ${response.status}`
      )
    }

    if (!response.body) {
      throw new AppError('NO_BODY', 'The API returned an empty response body')
    }

    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    const parser = new SseParser()
    let fullText = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      for (const delta of parser.push(chunk)) {
        fullText += delta
        try {
          onDelta(delta)
        } catch {
          // A destroyed renderer must not abort the model stream.
        }
      }
    }

    for (const delta of parser.flush()) {
      fullText += delta
      try {
        onDelta(delta)
      } catch {
        // Ignore renderer errors.
      }
    }

    if (!fullText.trim()) {
      throw new AppError('EMPTY_RESPONSE', 'The model returned no content')
    }

    return fullText
  } catch (error) {
    if (timedOut) {
      throw new AppError('TIMEOUT', 'The request timed out')
    }
    if (signal.aborted) {
      throw new AppError('ABORTED', 'Request aborted')
    }
    if (error instanceof AppError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('ABORTED', 'Request aborted')
    }
    if (error instanceof TypeError) {
      const detail = networkDetail(error)
      console.warn(`[llm] network error: ${detail}`)
      throw new AppError('NETWORK_ERROR', detail)
    }
    throw new AppError('LLM_ERROR', error instanceof Error ? error.message : 'Unknown LLM error')
  } finally {
    clearTimeout(timeoutId)
  }
}
