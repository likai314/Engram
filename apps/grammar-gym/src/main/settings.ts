import { safeStorage } from 'electron'
import type { AppSettings } from '../shared/types'
import { AppError } from '../shared/errors'
import type { GrammarDb } from './db'

const DEFAULT_BASE_URL = 'https://api.deepseek.com'
const DEFAULT_MODEL = 'deepseek-flash'
const DEFAULT_DAILY_GOAL = 10

export interface ApiConfig {
  baseUrl: string
  model: string
  apiKey: string
}

function clampDailyGoal(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DAILY_GOAL
  return Math.min(50, Math.max(5, Math.trunc(value)))
}

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return DEFAULT_BASE_URL

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new AppError('INVALID_BASE_URL', 'Base URL 不是有效的网址')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('INVALID_BASE_URL', 'Base URL 必须使用 http 或 https')
  }

  return trimmed.replace(/\/+$/, '')
}

async function encryptSecret(plain: string): Promise<string> {
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    const encrypted = await safeStorage.encryptStringAsync(plain)
    return `enc:${encrypted.toString('base64')}`
  }

  if (safeStorage.isEncryptionAvailable()) {
    return `enc:${safeStorage.encryptString(plain).toString('base64')}`
  }

  throw new AppError('SAFE_STORAGE_UNAVAILABLE', '系统安全存储不可用，无法保存 API Key')
}

async function decryptSecret(
  stored: string | null
): Promise<{ value: string | null; unreadable: boolean }> {
  if (!stored) return { value: null, unreadable: false }

  if (stored.startsWith('enc:')) {
    try {
      if (await safeStorage.isAsyncEncryptionAvailable()) {
        const decrypted = await safeStorage.decryptStringAsync(
          Buffer.from(stored.slice(4), 'base64')
        )
        return { value: decrypted.result, unreadable: false }
      }
      const decrypted = safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'))
      return { value: decrypted, unreadable: false }
    } catch {
      return { value: null, unreadable: true }
    }
  }

  if (stored.startsWith('plain:')) {
    try {
      return {
        value: Buffer.from(stored.slice(6), 'base64').toString('utf8'),
        unreadable: false
      }
    } catch {
      return { value: null, unreadable: true }
    }
  }

  return { value: null, unreadable: true }
}

export function getAppSettings(db: GrammarDb, profileId: string): AppSettings {
  const dailyGoal = Number(db.getProfileSetting(profileId, 'dailyGoal') ?? DEFAULT_DAILY_GOAL)
  return {
    baseUrl: db.getSetting('api.baseUrl') || DEFAULT_BASE_URL,
    model: db.getSetting('api.model') || DEFAULT_MODEL,
    useMock: db.getSetting('useMock') !== 'false',
    editMode: db.getProfileSetting(profileId, 'editMode') === 'true',
    dailyGoal: clampDailyGoal(dailyGoal)
  }
}

export function saveAppSettings(
  db: GrammarDb,
  profileId: string,
  patch: Partial<AppSettings>
): AppSettings {
  if (patch.baseUrl !== undefined) {
    db.setSetting('api.baseUrl', normalizeBaseUrl(patch.baseUrl))
  }

  if (patch.model !== undefined) {
    const model = patch.model.trim()
    if (!model) throw new AppError('INVALID_MODEL', '模型名称不能为空')
    db.setSetting('api.model', model)
  }

  if (patch.useMock !== undefined) {
    db.setSetting('useMock', patch.useMock ? 'true' : 'false')
  }

  if (patch.editMode !== undefined) {
    db.setProfileSetting(profileId, 'editMode', patch.editMode ? 'true' : 'false')
  }

  if (patch.dailyGoal !== undefined) {
    db.setProfileSetting(profileId, 'dailyGoal', String(clampDailyGoal(patch.dailyGoal)))
  }

  return getAppSettings(db, profileId)
}

export async function getStoredApiKey(db: GrammarDb): Promise<string | null> {
  const stored = db.getSetting('api.key')
  const result = await decryptSecret(stored)
  if (result.unreadable) {
    throw new AppError('KEY_UNREADABLE', '本机保存的 API Key 无法解密，请重新填写')
  }
  return result.value
}

export async function hasApiKey(db: GrammarDb): Promise<boolean> {
  const stored = db.getSetting('api.key')
  if (!stored) return false
  const result = await decryptSecret(stored)
  return Boolean(result.value)
}

export async function getApiKey(db: GrammarDb): Promise<string> {
  const stored = await getStoredApiKey(db)
  const key = stored?.trim()
  if (!key) {
    throw new AppError('NO_API_KEY', '还没有配置 DeepSeek API Key')
  }
  return key
}

export async function saveApiKey(db: GrammarDb, key: string | null): Promise<void> {
  const trimmed = key?.trim() ?? ''
  if (!trimmed) {
    db.deleteSetting('api.key')
    db.setSetting('useMock', 'true')
    return
  }

  db.setSetting('api.key', await encryptSecret(trimmed))
  db.setSetting('useMock', 'false')
}

export async function getApiConfig(db: GrammarDb): Promise<ApiConfig> {
  return {
    baseUrl: db.getSetting('api.baseUrl') || DEFAULT_BASE_URL,
    model: db.getSetting('api.model') || DEFAULT_MODEL,
    apiKey: await getApiKey(db)
  }
}
