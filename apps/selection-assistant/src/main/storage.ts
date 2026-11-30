import { app, safeStorage } from 'electron'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { ACTIONS, DEFAULT_MENU_SHORTCUT } from '../shared/actions'
import type {
  Bootstrap,
  GlobalSettings,
  GlobalSettingsPatch,
  Profile,
  ProfileSettings,
  ProfileSettingsPatch
} from '../shared/types'
import { EngramDb } from './db'
import { AppError } from './errors'

const GLOBAL_SCOPE = 'global'
const DEFAULT_BASE_URL = 'https://api.deepseek.com'
const DEFAULT_MODEL = 'deepseek-flash'

let db: EngramDb | null = null
let dataDir = ''

export interface ResolvedApiConfig {
  baseUrl: string
  model: string
  apiKey: string
}

function resolveDataDir(): string {
  const override = process.env.ENGRAM_DATA_DIR?.trim()
  if (override) return resolve(override)

  if (app.isPackaged) {
    return join(app.getPath('userData'), 'data')
  }

  const local = join(app.getAppPath(), 'data')
  try {
    mkdirSync(local, { recursive: true })
    return local
  } catch {
    return join(app.getPath('userData'), 'data')
  }
}

export function initStorage(): void {
  dataDir = resolveDataDir()
  mkdirSync(dataDir, { recursive: true })
  db = new EngramDb(join(dataDir, 'engram.db'))
}

export function closeStorage(): void {
  db?.close()
  db = null
}

export function getDataDir(): string {
  if (!dataDir) throw new Error('STORAGE_NOT_READY')
  return dataDir
}

export function getDb(): EngramDb {
  if (!db) throw new Error('STORAGE_NOT_READY')
  return db
}

async function encryptSecret(plain: string): Promise<string> {
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    const encrypted = await safeStorage.encryptStringAsync(plain)
    return `enc:${encrypted.toString('base64')}`
  }
  return `plain:${Buffer.from(plain, 'utf8').toString('base64')}`
}

async function decryptSecret(
  stored: string | null
): Promise<{ value: string | null; unreadable: boolean }> {
  if (!stored) return { value: null, unreadable: false }

  if (stored.startsWith('enc:')) {
    try {
      const decrypted = await safeStorage.decryptStringAsync(
        Buffer.from(stored.slice(4), 'base64')
      )
      return { value: decrypted.result, unreadable: false }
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

function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) return ''

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new AppError('INVALID_BASE_URL', 'Base URL is not a valid URL')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('INVALID_BASE_URL', 'Base URL must use http or https')
  }

  return trimmed.replace(/\/+$/, '')
}

export function getActiveProfileId(): string | null {
  const database = getDb()
  const configured = database.getSetting(GLOBAL_SCOPE, 'lastProfileId')
  if (configured && database.getProfile(configured)) return configured

  const first = database.listProfiles()[0]
  if (!first) return null
  database.setSetting(GLOBAL_SCOPE, 'lastProfileId', first.id)
  return first.id
}

export function setActiveProfileId(profileId: string): string {
  const database = getDb()
  if (!database.getProfile(profileId)) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')
  database.setSetting(GLOBAL_SCOPE, 'lastProfileId', profileId)
  return profileId
}

export function createProfile(name: string): Profile {
  const database = getDb()
  const profile = database.createProfile(name)
  setActiveProfileId(profile.id)
  return profile
}

export function renameProfile(profileId: string, name: string): Profile {
  return getDb().renameProfile(profileId, name)
}

export function deleteProfile(profileId: string): void {
  const database = getDb()
  const activeId = getActiveProfileId()
  const deleted = database.deleteProfile(profileId)
  if (!deleted) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')

  if (activeId === profileId) {
    const first = database.listProfiles()[0]
    if (first) database.setSetting(GLOBAL_SCOPE, 'lastProfileId', first.id)
    else database.deleteSetting(GLOBAL_SCOPE, 'lastProfileId')
  }
}

export async function setApiKey(scope: string, key: string | null): Promise<void> {
  const database = getDb()
  if (scope !== GLOBAL_SCOPE && !database.getProfile(scope)) {
    throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')
  }

  const trimmed = key?.trim() ?? ''
  if (!trimmed) {
    database.deleteSetting(scope, 'api.key')
    return
  }

  database.setSetting(scope, 'api.key', await encryptSecret(trimmed))
}

export function updateGlobalSettings(patch: GlobalSettingsPatch): void {
  const database = getDb()

  if (patch.apiBaseUrl !== undefined) {
    const baseUrl = normalizeBaseUrl(patch.apiBaseUrl)
    if (baseUrl) database.setSetting(GLOBAL_SCOPE, 'api.baseUrl', baseUrl)
    else database.deleteSetting(GLOBAL_SCOPE, 'api.baseUrl')
  }

  if (patch.apiModel !== undefined) {
    const model = patch.apiModel.trim()
    if (model) database.setSetting(GLOBAL_SCOPE, 'api.model', model)
    else database.deleteSetting(GLOBAL_SCOPE, 'api.model')
  }

  if (patch.autoIconEnabled !== undefined) {
    database.setSetting(GLOBAL_SCOPE, 'autoIconEnabled', patch.autoIconEnabled ? 'true' : 'false')
  }

  if (patch.menuShortcut !== undefined) {
    const shortcut = patch.menuShortcut.trim()
    if (shortcut) database.setSetting(GLOBAL_SCOPE, 'shortcut.menu', shortcut)
    else database.deleteSetting(GLOBAL_SCOPE, 'shortcut.menu')
  }

  if (patch.pausedUntil !== undefined) {
    if (patch.pausedUntil === null) database.deleteSetting(GLOBAL_SCOPE, 'pausedUntil')
    else database.setSetting(GLOBAL_SCOPE, 'pausedUntil', String(patch.pausedUntil))
  }
}

export function updateProfileSettings(profileId: string, patch: ProfileSettingsPatch): void {
  const database = getDb()
  if (!database.getProfile(profileId)) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')

  if (patch.useGlobalApi !== undefined) {
    database.setSetting(profileId, 'api.useGlobal', patch.useGlobalApi ? 'true' : 'false')
  }

  if (patch.apiBaseUrl !== undefined) {
    const baseUrl = patch.apiBaseUrl === null ? '' : normalizeBaseUrl(patch.apiBaseUrl)
    if (baseUrl) database.setSetting(profileId, 'api.baseUrl', baseUrl)
    else database.deleteSetting(profileId, 'api.baseUrl')
  }

  if (patch.apiModel !== undefined) {
    const model = patch.apiModel === null ? '' : patch.apiModel.trim()
    if (model) database.setSetting(profileId, 'api.model', model)
    else database.deleteSetting(profileId, 'api.model')
  }
}

export async function getGlobalSettings(): Promise<GlobalSettings> {
  const database = getDb()
  const storedKey = await decryptSecret(database.getSetting(GLOBAL_SCOPE, 'api.key'))
  const envKey = process.env.OPENAI_API_KEY?.trim() ?? ''
  const pausedUntilRaw = database.getSetting(GLOBAL_SCOPE, 'pausedUntil')
  const pausedUntil = pausedUntilRaw ? Number(pausedUntilRaw) : null

  return {
    apiBaseUrl: database.getSetting(GLOBAL_SCOPE, 'api.baseUrl') || DEFAULT_BASE_URL,
    apiModel: database.getSetting(GLOBAL_SCOPE, 'api.model') || DEFAULT_MODEL,
    hasApiKey: Boolean(storedKey.value || envKey),
    apiKeyUnreadable: storedKey.unreadable,
    menuShortcut: database.getSetting(GLOBAL_SCOPE, 'shortcut.menu') || DEFAULT_MENU_SHORTCUT,
    lastProfileId: database.getSetting(GLOBAL_SCOPE, 'lastProfileId'),
    autoIconEnabled: database.getSetting(GLOBAL_SCOPE, 'autoIconEnabled') !== 'false',
    pausedUntil: pausedUntil && pausedUntil > Date.now() ? pausedUntil : null
  }
}

export async function getProfileSettings(profileId: string): Promise<ProfileSettings> {
  const database = getDb()
  if (!database.getProfile(profileId)) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')

  const settings = database.getSettings(profileId)
  const useGlobalApi = settings['api.useGlobal'] !== 'false'
  const [profileKey, globalKey] = await Promise.all([
    decryptSecret(settings['api.key'] ?? null),
    decryptSecret(database.getSetting(GLOBAL_SCOPE, 'api.key'))
  ])
  const envKey = process.env.OPENAI_API_KEY?.trim() ?? ''

  const effectiveKey = useGlobalApi
    ? globalKey.value || envKey
    : profileKey.value || globalKey.value || envKey
  const unreadable = useGlobalApi
    ? globalKey.unreadable
    : profileKey.unreadable || (!profileKey.value && globalKey.unreadable)

  return {
    useGlobalApi,
    apiBaseUrl: settings['api.baseUrl'] ?? null,
    apiModel: settings['api.model'] ?? null,
    hasApiKey: Boolean(effectiveKey),
    hasOwnApiKey: Boolean(profileKey.value),
    apiKeyUnreadable: unreadable
  }
}

export async function resolveApiConfig(profileId: string): Promise<ResolvedApiConfig> {
  const database = getDb()
  if (!database.getProfile(profileId)) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')

  const global = database.getSettings(GLOBAL_SCOPE)
  const profile = database.getSettings(profileId)
  const useGlobalApi = profile['api.useGlobal'] !== 'false'

  const baseUrl = normalizeBaseUrl(
    (!useGlobalApi && profile['api.baseUrl']) ||
      global['api.baseUrl'] ||
      process.env.OPENAI_BASE_URL ||
      DEFAULT_BASE_URL
  )
  if (!baseUrl) throw new AppError('INVALID_BASE_URL', 'Base URL is empty')

  const model =
    ((!useGlobalApi && profile['api.model']) ||
      global['api.model'] ||
      process.env.OPENAI_MODEL ||
      DEFAULT_MODEL
    ).trim()

  const profileKeyStored = !useGlobalApi ? (profile['api.key'] ?? null) : null
  const profileKey = await decryptSecret(profileKeyStored)
  if (profileKey.unreadable) {
    throw new AppError('KEY_UNREADABLE', 'The profile API key cannot be decrypted')
  }

  let apiKey = profileKey.value?.trim() ?? ''
  if (!apiKey) {
    const globalKey = await decryptSecret(global['api.key'] ?? null)
    if (globalKey.unreadable) {
      throw new AppError('KEY_UNREADABLE', 'The global API key cannot be decrypted')
    }
    apiKey = globalKey.value?.trim() ?? ''
  }
  if (!apiKey) apiKey = process.env.OPENAI_API_KEY?.trim() ?? ''

  if (!model) throw new AppError('NO_MODEL', 'No model configured')
  if (!apiKey) throw new AppError('NO_API_KEY', 'No API key configured')

  return { baseUrl, model, apiKey }
}

export async function getBootstrap(): Promise<Bootstrap> {
  const database = getDb()
  const profiles = database.listProfiles()
  const activeProfileId = getActiveProfileId()

  return {
    profiles,
    activeProfileId,
    activeProfileSettings: activeProfileId ? await getProfileSettings(activeProfileId) : null,
    global: await getGlobalSettings(),
    actions: ACTIONS,
    version: app.getVersion(),
    dataDir: getDataDir(),
    platform: process.platform
  }
}
