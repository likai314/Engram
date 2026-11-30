import type { ApiConfig } from './settings'
import { AppError } from '../shared/errors'

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

interface ChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | Array<{ type?: string; text?: string }>
    }
  }>
  error?: { message?: string }
}

function endpointFor(baseUrl: string): string {
  const clean = baseUrl.trim().replace(/\/+$/, '')
  if (clean.endsWith('/chat/completions')) return clean
  return `${clean}/chat/completions`
}

function contentOf(data: ChatCompletionResponse): string {
  const content = data.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content.map((part) => part.text ?? '').join('')
  }
  throw new AppError('API_EMPTY_RESPONSE', 'DeepSeek 返回了空内容')
}

function errorDetail(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string }; message?: string }
    return parsed.error?.message || parsed.message || raw
  } catch {
    return raw
  }
}

export interface ChatOptions {
  temperature?: number
  json?: boolean
  timeoutMs?: number
}

export async function chatCompletion(
  config: ApiConfig,
  messages: ChatMessage[],
  options: ChatOptions = {}
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? 90_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  const makeBody = (json: boolean): string =>
    JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? 0.4,
      stream: false,
      ...(json ? { response_format: { type: 'json_object' } } : {})
    })

  const send = async (json: boolean): Promise<Response> =>
    fetch(endpointFor(config.baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`
      },
      body: makeBody(json),
      signal: controller.signal
    })

  try {
    let response = await send(options.json !== false)
    let raw = await response.text()

    // Some OpenAI-compatible endpoints reject response_format. Retry once
    // without it rather than failing the whole practice session.
    if (
      !response.ok &&
      options.json !== false &&
      response.status === 400 &&
      /response_format|json_object/i.test(raw)
    ) {
      response = await send(false)
      raw = await response.text()
    }

    if (!response.ok) {
      throw new AppError(
        'API_ERROR',
        `DeepSeek 请求失败（HTTP ${response.status}）：${errorDetail(raw).slice(0, 300)}`
      )
    }

    let data: ChatCompletionResponse
    try {
      data = JSON.parse(raw) as ChatCompletionResponse
    } catch {
      throw new AppError('API_INVALID_RESPONSE', 'DeepSeek 返回的内容不是合法 JSON')
    }

    if (data.error?.message) {
      throw new AppError('API_ERROR', data.error.message)
    }

    return contentOf(data)
  } catch (error) {
    if (error instanceof AppError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError('API_TIMEOUT', 'DeepSeek 请求超时，请稍后重试')
    }
    const message = error instanceof Error ? error.message : String(error)
    throw new AppError('API_ERROR', `无法连接 DeepSeek：${message}`)
  } finally {
    clearTimeout(timer)
  }
}

export function extractJson(text: string): unknown {
  const trimmed = text.trim()
  if (!trimmed) throw new AppError('INVALID_JSON', '模型没有返回内容')

  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

  const candidates = [cleaned]
  const objectStart = cleaned.indexOf('{')
  const objectEnd = cleaned.lastIndexOf('}')
  if (objectStart >= 0 && objectEnd > objectStart) {
    candidates.push(cleaned.slice(objectStart, objectEnd + 1))
  }
  const arrayStart = cleaned.indexOf('[')
  const arrayEnd = cleaned.lastIndexOf(']')
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    candidates.push(cleaned.slice(arrayStart, arrayEnd + 1))
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown
    } catch {
      // Try the next candidate.
    }
  }

  throw new AppError('INVALID_JSON', '模型返回的内容不是有效 JSON')
}

export async function chatJson(
  config: ApiConfig,
  messages: ChatMessage[],
  options: ChatOptions = {}
): Promise<unknown> {
  const content = await chatCompletion(config, messages, { ...options, json: true })
  return extractJson(content)
}
