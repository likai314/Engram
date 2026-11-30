import type { IpcError } from '../shared/types'

export class AppError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

export function toIpcError(error: unknown): IpcError {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message }
  }

  if (error instanceof Error) {
    if (/^[A-Z][A-Z0-9_]+(?::.*)?$/.test(error.message)) {
      return { code: error.message.split(':')[0], message: error.message }
    }
    if (error.name === 'AbortError') {
      return { code: 'ABORTED', message: 'Request aborted' }
    }
    return { code: 'INTERNAL', message: error.message }
  }

  return { code: 'INTERNAL', message: 'Unknown error' }
}
