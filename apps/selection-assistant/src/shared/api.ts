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
} from './types'

export interface EngramApi {
  bootstrap(): Promise<IpcResult<Bootstrap>>
  profiles: {
    create(name: string): Promise<IpcResult<Bootstrap>>
    rename(id: string, name: string): Promise<IpcResult<Bootstrap>>
    remove(id: string): Promise<IpcResult<Bootstrap>>
    switch(id: string): Promise<IpcResult<Bootstrap>>
  }
  settings: {
    updateGlobal(patch: GlobalSettingsPatch): Promise<IpcResult<Bootstrap>>
    updateProfile(profileId: string, patch: ProfileSettingsPatch): Promise<IpcResult<Bootstrap>>
    setApiKey(scope: string, key: string | null): Promise<IpcResult<Bootstrap>>
  }
  shortcuts: {
    pause(): Promise<IpcResult<void>>
    resume(): Promise<IpcResult<void>>
  }
  history: {
    list(query: HistoryQuery): Promise<IpcResult<HistoryEntry[]>>
    remove(id: string, profileId: string): Promise<IpcResult<void>>
  }
  summary: {
    generate(profileId: string): Promise<IpcResult<SummaryResult>>
  }
  llm: {
    run(request: RunRequest): Promise<IpcResult<RunResult>>
    abort(requestId: string): Promise<IpcResult<void>>
    onChunk(listener: (event: LlmChunkEvent) => void): () => void
  }
  capture: {
    run(): Promise<IpcResult<CaptureResult>>
  }
  popup: {
    consume(): Promise<IpcResult<PopupOpenPayload | null>>
    onOpen(listener: (payload: PopupOpenPayload) => void): () => void
    resize(height: number): Promise<IpcResult<void>>
    close(): Promise<IpcResult<void>>
    openMain(page?: AppPage): Promise<IpcResult<void>>
  }
  data: {
    export(scope: 'all' | 'current'): Promise<IpcResult<ExportResult>>
    import(): Promise<IpcResult<ImportResult>>
    openDataDir(): Promise<IpcResult<void>>
  }
  events: {
    onNavigate(listener: (page: AppPage) => void): () => void
    onHistoryChanged(listener: () => void): () => void
  }
}
