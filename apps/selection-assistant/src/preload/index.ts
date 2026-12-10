import { contextBridge, ipcRenderer } from 'electron'
import type { EngramApi } from '../shared/api'
import type {
  AppPage,
  Bootstrap,
  CaptureResult,
  ExportResult,
  GlobalSettingsPatch,
  HistoryEntry,
  HistoryQuery,
  ImportResult,
  IpcResult,
  LlmChunkEvent,
  PopupOpenPayload,
  ProfileSettingsPatch,
  RunRequest,
  RunResult,
  SummaryResult
} from '../shared/types'

function invoke<T>(channel: string, ...args: unknown[]): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResult<T>>
}

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T): void => {
    listener(payload)
  }
  ipcRenderer.on(channel, handler)
  return () => {
    ipcRenderer.removeListener(channel, handler)
  }
}

const api: EngramApi = {
  bootstrap: () => invoke<Bootstrap>('app:bootstrap'),
  profiles: {
    create: (name: string) => invoke<Bootstrap>('profiles:create', name),
    rename: (id: string, name: string) => invoke<Bootstrap>('profiles:rename', id, name),
    remove: (id: string) => invoke<Bootstrap>('profiles:remove', id),
    switch: (id: string) => invoke<Bootstrap>('profiles:switch', id)
  },
  settings: {
    updateGlobal: (patch: GlobalSettingsPatch) =>
      invoke<Bootstrap>('settings:global:update', patch),
    updateProfile: (profileId: string, patch: ProfileSettingsPatch) =>
      invoke<Bootstrap>('settings:profile:update', profileId, patch),
    setApiKey: (scope: string, key: string | null) =>
      invoke<Bootstrap>('settings:apiKey:set', scope, key)
  },
  shortcuts: {
    pause: () => invoke<void>('shortcuts:pause'),
    resume: () => invoke<void>('shortcuts:resume')
  },
  history: {
    list: (query: HistoryQuery) => invoke<HistoryEntry[]>('history:list', query),
    remove: (id: string, profileId: string) =>
      invoke<void>('history:remove', id, profileId)
  },
  summary: {
    generate: (profileId: string) => invoke<SummaryResult>('summary:generate', profileId)
  },
  llm: {
    run: (request: RunRequest) => invoke<RunResult>('llm:run', request),
    abort: (requestId: string) => invoke<void>('llm:abort', requestId),
    onChunk: (listener: (event: LlmChunkEvent) => void) =>
      subscribe<LlmChunkEvent>('llm:chunk', listener)
  },
  capture: {
    run: () => invoke<CaptureResult>('capture:run')
  },
  popup: {
    consume: () => invoke<PopupOpenPayload | null>('popup:consume'),
    onOpen: (listener: (payload: PopupOpenPayload) => void) =>
      subscribe<PopupOpenPayload>('popup:open', listener),
    resize: (height: number) => invoke<void>('popup:resize', height),
    close: () => invoke<void>('popup:close'),
    openMain: (page?: AppPage) => invoke<void>('popup:openMain', page)
  },
  data: {
    export: (scope: 'all' | 'current') => invoke<ExportResult>('data:export', scope),
    import: () => invoke<ImportResult>('data:import'),
    openDataDir: () => invoke<void>('app:openDataDir')
  },
  events: {
    onNavigate: (listener: (page: AppPage) => void) =>
      subscribe<AppPage>('main:navigate', listener),
    onHistoryChanged: (listener: () => void) => subscribe<void>('history:changed', listener)
  }
}

contextBridge.exposeInMainWorld('engram', api)
