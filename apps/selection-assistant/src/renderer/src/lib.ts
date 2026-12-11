import type { IpcError, IpcResult } from '../../shared/types'

export class ClientError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ClientError'
    this.code = code
  }
}

export function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) throw new ClientError(result.error.code, result.error.message)
  return result.data
}

const ERROR_MESSAGES: Record<string, string> = {
  NO_API_KEY: '还没有配置 API key。打开设置填写后再试。',
  NO_MODEL: '还没有填写模型名。',
  KEY_UNREADABLE: 'API key 无法解密（可能来自另一台设备），请在设置里重新填写。',
  INVALID_API_KEY: 'API key 无效。',
  FORBIDDEN: '接口拒绝访问（403）。',
  NOT_FOUND: '接口地址或模型名不对（404）。',
  RATE_LIMITED: '请求太频繁（429），稍后再试。',
  UPSTREAM_ERROR: '接口服务异常（5xx），稍后再试。',
  NETWORK_ERROR: '连不上接口，检查网络、DNS 或代理设置后重试。',
  TIMEOUT: '请求超时，稍后再试。',
  ABORTED: '已取消。',
  EMPTY_RESPONSE: '模型没有返回内容。',
  EMPTY_INPUT: '先选中或粘贴一段文字。',
  INPUT_TOO_LONG: '选中内容超过 4,000 字符。',
  UNKNOWN_ACTION: '未知动作。',
  INVALID_BASE_URL: 'Base URL 不是有效的 http/https 地址。',
  PROFILE_NAME_EMPTY: 'Profile 名称不能为空。',
  PROFILE_NAME_TOO_LONG: 'Profile 名称最多 40 个字符。',
  PROFILE_NAME_EXISTS: '同名的 Profile 已存在。',
  PROFILE_NOT_FOUND: 'Profile 不存在。',
  IMPORT_INVALID: '导入文件格式不对。',
  IMPORT_TOO_LARGE: '导入文件超过 50 MB。',
  NO_HISTORY: '还没有语法订正或表达润色记录，先积累几条再总结。',
  SUMMARY_FORMAT: '模型返回的总结格式不正确，请重新生成。',
  SHORTCUT_IN_USE: '这个快捷键被系统或其他应用占用了，换一个再试。',
  BAD_REQUEST: '请求参数不对。'
}

export function errorText(error: unknown): string {
  if (error instanceof ClientError) {
    return ERROR_MESSAGES[error.code] ?? error.message
  }

  if (error instanceof Error) {
    for (const [code, message] of Object.entries(ERROR_MESSAGES)) {
      if (error.message === code || error.message.startsWith(`${code}:`)) return message
    }
    return error.message
  }

  return '发生未知错误。'
}

export function isApiConfigError(error: unknown): boolean {
  return (
    error instanceof ClientError &&
    ['NO_API_KEY', 'NO_MODEL', 'KEY_UNREADABLE', 'INVALID_API_KEY', 'INVALID_BASE_URL'].includes(
      error.code
    )
  )
}

export function newRequestId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const ok = document.execCommand('copy')
      textarea.remove()
      return ok
    } catch {
      return false
    }
  }
}

export function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', { hour12: false })
}

export function errorFromIpc(error: IpcError): ClientError {
  return new ClientError(error.code, error.message)
}
