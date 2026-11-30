import type { ErrorPayload } from './types'

export class AppError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

export function toErrorPayload(error: unknown): ErrorPayload {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message }
  }

  if (error instanceof Error) {
    return { code: 'UNEXPECTED', message: error.message }
  }

  return { code: 'UNEXPECTED', message: String(error) }
}
