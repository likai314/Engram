export type Language = 'en' | 'zh' | 'mixed' | 'unknown'
export type InputKind = 'word' | 'sentence' | 'paragraph'
export type OutputMode = 'translation' | 'correction' | 'explain'
export type AppPage = 'history' | 'settings'

export interface ActionMeta {
  id: string
  label: string
  description: string
  appliesTo: Language[]
  shortcut: string | null
  order: number
  outputMode: OutputMode
}

export interface Profile {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface HistoryEntry {
  id: string
  profileId: string
  actionId: string
  sourceText: string
  resultText: string
  model: string | null
  createdAt: string
}

export interface GlobalSettings {
  apiBaseUrl: string
  apiModel: string
  hasApiKey: boolean
  apiKeyUnreadable: boolean
  menuShortcut: string
  lastProfileId: string | null
  autoIconEnabled: boolean
  pausedUntil: number | null
}

export interface ProfileSettings {
  useGlobalApi: boolean
  apiBaseUrl: string | null
  apiModel: string | null
  hasApiKey: boolean
  hasOwnApiKey: boolean
  apiKeyUnreadable: boolean
}

export interface Bootstrap {
  profiles: Profile[]
  activeProfileId: string | null
  activeProfileSettings: ProfileSettings | null
  global: GlobalSettings
  actions: ActionMeta[]
  version: string
  dataDir: string
  platform: string
}

export interface PopupOpenPayload {
  id: string
  text: string
  autoAction: string | null
  error: string | null
}

export interface LlmChunkEvent {
  requestId: string
  delta: string
}

export interface RunRequest {
  requestId: string
  profileId: string
  actionId: string
  text: string
}

export interface RunResult {
  resultText: string
  model: string
  historyId: string | null
}

export interface SummaryIssue {
  title: string
  problem: string
  examples: string[]
  fix: string
}

export interface SummaryResult {
  overall: string
  issues: SummaryIssue[]
  practice: string[]
  model: string
  entryCount: number
  generatedAt: string
}

export interface IpcError {
  code: string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export interface GlobalSettingsPatch {
  apiBaseUrl?: string
  apiModel?: string
  menuShortcut?: string
  autoIconEnabled?: boolean
  pausedUntil?: number | null
}

export interface ProfileSettingsPatch {
  useGlobalApi?: boolean
  apiBaseUrl?: string | null
  apiModel?: string | null
}

export interface HistoryQuery {
  profileId: string
  query?: string
  actionId?: string
  limit?: number
  offset?: number
}

export interface CaptureResult {
  text: string | null
  error: string | null
}

export interface ExportResult {
  path: string | null
  profiles: number
  entries: number
}

export interface ImportSummary {
  profilesCreated: number
  profilesMerged: number
  historyImported: number
  historySkipped: number
}

export interface ImportResult {
  path: string | null
  summary: ImportSummary
}

export interface ExportHistoryEntry {
  id: string
  actionId: string
  sourceText: string
  resultText: string
  model: string | null
  createdAt: string
}

export interface ExportProfile {
  id: string
  name: string
  createdAt: string
  history: ExportHistoryEntry[]
}

export interface ExportData {
  format: 'engram-selection-assistant'
  version: 1
  exportedAt: string
  appVersion: string
  profiles: ExportProfile[]
}
