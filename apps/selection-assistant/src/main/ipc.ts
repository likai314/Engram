import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, dialog, ipcMain, shell } from 'electron'
import type { IpcResult } from '../shared/types'
import {
  classifyInput,
  detectLanguage,
  MAX_INPUT_CHARS,
  normalizeInput
} from '../shared/text'
import type {
  AppPage,
  Bootstrap,
  CaptureResult,
  ExportResult,
  GlobalSettingsPatch,
  HistoryEntry,
  HistoryQuery,
  ImportResult,
  PopupOpenPayload,
  ProfileSettingsPatch,
  RunRequest,
  RunResult,
  SummaryResult
} from '../shared/types'
import { captureSelection } from './capture'
import {
  ACTIONS,
  DEFAULT_MENU_SHORTCUT,
  getAction,
  isRecordedAction,
  RECORDED_ACTION_IDS
} from '../shared/actions'
import { getDb, getDataDir, getBootstrap, getGlobalSettings, resolveApiConfig } from './storage'
import {
  createProfile,
  deleteProfile,
  getActiveProfileId,
  renameProfile,
  setActiveProfileId,
  setApiKey,
  updateGlobalSettings,
  updateProfileSettings
} from './storage'
import { buildMessages, buildSummaryMessages } from './prompts'
import { parseSummaryReport } from './summary'
import { streamCompletion } from './llm'
import { AppError, toIpcError } from './errors'
import { exportDataSchema } from './import-schema'
import type { ExportData } from '../shared/types'
import { registerGlobalShortcuts, unregisterGlobalShortcuts } from './shortcuts'
import {
  consumePendingPopup,
  getMainWindow,
  hidePopup,
  notifyHistoryChanged,
  resizePopup,
  sendToPopup,
  showMainWindow
} from './windows'

type InvokeHandler<T> = (event: Electron.IpcMainInvokeEvent, ...args: unknown[]) => T | Promise<T>

const activeRequests = new Map<string, AbortController>()

function handle<T>(channel: string, handler: InvokeHandler<T>): void {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<T>> => {
    try {
      return { ok: true, data: await handler(event, ...args) }
    } catch (error) {
      return { ok: false, error: toIpcError(error) }
    }
  })
}

function asRecord(value: unknown, name: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('BAD_REQUEST', `${name} must be an object`)
  }
  return value as Record<string, unknown>
}

function asString(value: unknown, name: string, max = 4000): string {
  if (typeof value !== 'string') throw new AppError('BAD_REQUEST', `${name} must be a string`)
  if (value.length > max) throw new AppError('BAD_REQUEST', `${name} is too long`)
  return value
}

function asOptionalString(value: unknown, name: string, max = 4000): string | undefined {
  if (value === undefined) return undefined
  return asString(value, name, max)
}

function asOptionalNullableString(
  value: unknown,
  name: string,
  max = 4000
): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  return asString(value, name, max)
}

function asNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new AppError('BAD_REQUEST', `${name} must be a number`)
  }
  return value
}

function asBoolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new AppError('BAD_REQUEST', `${name} must be a boolean`)
  return value
}

function requireProfile(profileId: string): void {
  if (!getDb().getProfile(profileId)) throw new AppError('PROFILE_NOT_FOUND', 'Profile not found')
}

const SUMMARY_HISTORY_LIMIT = 20
const MAX_IMPORT_BYTES = 50 * 1024 * 1024

function exportFileName(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  return `selection-assistant-backup-${stamp}.json`
}

export function registerIpc(): void {
  handle<Bootstrap>('app:bootstrap', () => getBootstrap())

  handle<void>('app:openDataDir', async () => {
    const error = await shell.openPath(getDataDir())
    if (error) throw new AppError('OPEN_DATA_DIR_FAILED', error)
  })

  handle<Bootstrap>('profiles:create', (_event, nameArg) => {
    const name = asString(nameArg, 'name', 80)
    createProfile(name)
    return getBootstrap()
  })

  handle<Bootstrap>('profiles:rename', (_event, idArg, nameArg) => {
    const id = asString(idArg, 'profileId', 100)
    const name = asString(nameArg, 'name', 80)
    renameProfile(id, name)
    return getBootstrap()
  })

  handle<Bootstrap>('profiles:remove', (_event, idArg) => {
    const id = asString(idArg, 'profileId', 100)
    deleteProfile(id)
    return getBootstrap()
  })

  handle<Bootstrap>('profiles:switch', (_event, idArg) => {
    const id = asString(idArg, 'profileId', 100)
    setActiveProfileId(id)
    return getBootstrap()
  })

  handle<Bootstrap>('settings:global:update', async (_event, patchArg) => {
    const patch = asRecord(patchArg, 'patch')
    const next: GlobalSettingsPatch = {}

    const baseUrl = asOptionalString(patch.apiBaseUrl, 'apiBaseUrl', 500)
    if (baseUrl !== undefined) next.apiBaseUrl = baseUrl

    const model = asOptionalString(patch.apiModel, 'apiModel', 200)
    if (model !== undefined) next.apiModel = model

    const menuShortcut = asOptionalString(patch.menuShortcut, 'menuShortcut', 100)
    if (menuShortcut !== undefined) {
      const trimmed = menuShortcut.trim()
      const conflicts = ACTIONS.some(
        (action) => action.shortcut?.toLowerCase() === trimmed.toLowerCase()
      )
      if (trimmed && conflicts) {
        throw new AppError('SHORTCUT_IN_USE', 'The shortcut is already used by an action')
      }
      next.menuShortcut = menuShortcut
    }

    if (patch.autoIconEnabled !== undefined) {
      next.autoIconEnabled = asBoolean(patch.autoIconEnabled, 'autoIconEnabled')
    }

    if (patch.pausedUntil !== undefined) {
      if (patch.pausedUntil !== null && typeof patch.pausedUntil !== 'number') {
        throw new AppError('BAD_REQUEST', 'pausedUntil must be a number or null')
      }
      next.pausedUntil = patch.pausedUntil as number | null
    }

    const shortcutChanged = next.menuShortcut !== undefined
    const previousShortcut = shortcutChanged ? (await getGlobalSettings()).menuShortcut : null

    updateGlobalSettings(next)

    if (shortcutChanged) {
      const registration = await registerGlobalShortcuts()
      if (!registration.menu) {
        updateGlobalSettings({
          menuShortcut: previousShortcut ?? DEFAULT_MENU_SHORTCUT
        })
        await registerGlobalShortcuts()
        throw new AppError('SHORTCUT_IN_USE', 'The shortcut could not be registered')
      }
    }

    return getBootstrap()
  })

  handle<Bootstrap>('settings:profile:update', (_event, profileIdArg, patchArg) => {
    const profileId = asString(profileIdArg, 'profileId', 100)
    requireProfile(profileId)
    const patch = asRecord(patchArg, 'patch')
    const next: ProfileSettingsPatch = {}

    if (patch.useGlobalApi !== undefined) {
      next.useGlobalApi = asBoolean(patch.useGlobalApi, 'useGlobalApi')
    }

    const baseUrl = asOptionalNullableString(patch.apiBaseUrl, 'apiBaseUrl', 500)
    if (baseUrl !== undefined) next.apiBaseUrl = baseUrl

    const model = asOptionalNullableString(patch.apiModel, 'apiModel', 200)
    if (model !== undefined) next.apiModel = model

    updateProfileSettings(profileId, next)
    return getBootstrap()
  })

  handle<Bootstrap>('settings:apiKey:set', async (_event, scopeArg, keyArg) => {
    const scope = asString(scopeArg, 'scope', 100)
    if (keyArg !== null && keyArg !== undefined && typeof keyArg !== 'string') {
      throw new AppError('BAD_REQUEST', 'key must be a string or null')
    }
    await setApiKey(scope, typeof keyArg === 'string' ? keyArg : null)
    return getBootstrap()
  })

  handle<void>('shortcuts:pause', () => {
    unregisterGlobalShortcuts()
  })

  handle<void>('shortcuts:resume', async () => {
    await registerGlobalShortcuts()
  })

  handle<HistoryEntry[]>('history:list', (_event, queryArg) => {
    const query = asRecord(queryArg, 'query')
    const profileId = asString(query.profileId, 'profileId', 100)
    requireProfile(profileId)

    const options: HistoryQuery = {
      profileId,
      query: asOptionalString(query.query, 'query', 200),
      actionId: asOptionalString(query.actionId, 'actionId', 100),
      limit:
        query.limit === undefined ? undefined : Math.min(100, Math.max(1, asNumber(query.limit, 'limit'))),
      offset: query.offset === undefined ? undefined : Math.max(0, asNumber(query.offset, 'offset'))
    }

    return getDb().listHistory(profileId, options)
  })

  handle<void>('history:remove', (_event, idArg, profileIdArg) => {
    const id = asString(idArg, 'id', 100)
    const profileId = asString(profileIdArg, 'profileId', 100)
    requireProfile(profileId)
    getDb().deleteHistory(profileId, id)
    notifyHistoryChanged()
  })

  handle<SummaryResult>('summary:generate', async (_event, profileIdArg) => {
    const profileId = asString(profileIdArg, 'profileId', 100)
    requireProfile(profileId)

    const entries = getDb().listHistory(profileId, {
      limit: SUMMARY_HISTORY_LIMIT,
      actionIds: [...RECORDED_ACTION_IDS]
    })
    if (entries.length === 0) {
      throw new AppError('NO_HISTORY', 'No grammar or polish history yet')
    }

    const summary = buildSummaryMessages(entries)
    const api = await resolveApiConfig(profileId)
    const controller = new AbortController()
    const text = await streamCompletion(api, summary.messages, controller.signal, () => {})

    let report: ReturnType<typeof parseSummaryReport>
    try {
      report = parseSummaryReport(text)
    } catch {
      const retry = await streamCompletion(
        api,
        [
          ...summary.messages,
          {
            role: 'user',
            content:
              '上次输出不是合法 JSON。请只返回符合要求的 JSON 对象，不要 Markdown、代码围栏或额外说明。'
          }
        ],
        new AbortController().signal,
        () => {}
      )
      report = parseSummaryReport(retry)
    }

    return {
      ...report,
      model: api.model,
      entryCount: summary.included,
      generatedAt: new Date().toISOString()
    }
  })

  handle<RunResult>('llm:run', async (_event, requestArg) => {
    const request = asRecord(requestArg, 'request') as unknown as RunRequest
    const requestId = asString(request.requestId, 'requestId', 100)
    const profileId = asString(request.profileId, 'profileId', 100)
    const actionId = asString(request.actionId, 'actionId', 100)
    const text = normalizeInput(asString(request.text, 'text', MAX_INPUT_CHARS + 1000))

    if (!text) throw new AppError('EMPTY_INPUT', 'No text selected')
    if (text.length > MAX_INPUT_CHARS) {
      throw new AppError('INPUT_TOO_LONG', `Selected text is longer than ${MAX_INPUT_CHARS} characters`)
    }

    requireProfile(profileId)
    const action = getAction(actionId)
    if (!action) throw new AppError('UNKNOWN_ACTION', `Unknown action: ${actionId}`)

    const api = await resolveApiConfig(profileId)
    const language = detectLanguage(text)
    const kind = classifyInput(text)
    const messages = buildMessages(action.id, text, language, kind)

    const previous = activeRequests.get(requestId)
    previous?.abort()
    const controller = new AbortController()
    activeRequests.set(requestId, controller)

    try {
      const result = await streamCompletion(api, messages, controller.signal, (delta) => {
        sendToPopup('llm:chunk', { requestId, delta })
      })

      if (!isRecordedAction(action.id)) {
        return { resultText: result, model: api.model, historyId: null }
      }

      const entry = getDb().addHistory({
        profileId,
        actionId: action.id,
        sourceText: text,
        resultText: result,
        model: api.model
      })
      notifyHistoryChanged()
      return { resultText: result, model: api.model, historyId: entry.id }
    } finally {
      activeRequests.delete(requestId)
    }
  })

  handle<void>('llm:abort', (_event, requestIdArg) => {
    const requestId = asString(requestIdArg, 'requestId', 100)
    activeRequests.get(requestId)?.abort()
  })

  handle<CaptureResult>('capture:run', () => captureSelection())

  handle<PopupOpenPayload | null>('popup:consume', () => consumePendingPopup())

  handle<void>('popup:resize', (_event, heightArg) => {
    const height = asNumber(heightArg, 'height')
    resizePopup(height)
  })

  handle<void>('popup:close', () => hidePopup())

  handle<void>('popup:openMain', (_event, pageArg) => {
    const page = pageArg === 'settings' ? 'settings' : pageArg === 'history' ? 'history' : undefined
    hidePopup()
    showMainWindow(page as AppPage | undefined)
  })

  handle<ExportResult>('data:export', async (_event, scopeArg) => {
    const scope = scopeArg === 'current' ? 'current' : 'all'
    const activeId = getActiveProfileId()
    if (scope === 'current' && !activeId) {
      throw new AppError('NO_ACTIVE_PROFILE', 'No active profile')
    }

    const data = getDb().exportData(scope, activeId, app.getVersion())
    const defaultPath = join(app.getPath('documents'), exportFileName())
    const options: Electron.SaveDialogOptions = {
      title: '导出 Selection Assistant 数据',
      defaultPath,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const parent = getMainWindow()
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options)

    if (result.canceled || !result.filePath) {
      return { path: null, profiles: 0, entries: 0 }
    }

    await writeFile(result.filePath, JSON.stringify(data, null, 2), 'utf8')
    return {
      path: result.filePath,
      profiles: data.profiles.length,
      entries: data.profiles.reduce((total, profile) => total + profile.history.length, 0)
    }
  })

  handle<ImportResult>('data:import', async () => {
    const options: Electron.OpenDialogOptions = {
      title: '导入 Selection Assistant 数据',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const parent = getMainWindow()
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options)

    if (result.canceled || result.filePaths.length === 0) {
      return {
        path: null,
        summary: {
          profilesCreated: 0,
          profilesMerged: 0,
          historyImported: 0,
          historySkipped: 0
        }
      }
    }

    const filePath = result.filePaths[0]
    const info = await stat(filePath)
    if (info.size > MAX_IMPORT_BYTES) {
      throw new AppError('IMPORT_TOO_LARGE', 'The import file is larger than 50 MB')
    }

    const raw = await readFile(filePath, 'utf8')
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      throw new AppError('IMPORT_INVALID', 'The import file is not valid JSON')
    }

    const validated = exportDataSchema.safeParse(parsed)
    if (!validated.success) {
      const issue = validated.error.issues[0]
      throw new AppError(
        'IMPORT_INVALID',
        issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid import file'
      )
    }

    const summary = getDb().importData(validated.data as ExportData)
    notifyHistoryChanged()
    return { path: filePath, summary }
  })
}
