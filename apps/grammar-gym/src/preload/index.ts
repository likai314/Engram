import { contextBridge, ipcRenderer } from 'electron'
import type { GrammarGymApi } from '../shared/api'
import type { GenerateProgress, IpcResult } from '../shared/types'

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as IpcResult<T>
  if (!result.ok) {
    const error = new Error(result.error.message) as Error & { code?: string }
    error.code = result.error.code
    throw error
  }
  return result.data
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

const api: GrammarGymApi = {
  bootstrap: () => invoke('app:bootstrap'),
  createProfile: (name) => invoke('profiles:create', name),
  switchProfile: (id) => invoke('profiles:switch', id),
  renameProfile: (id, name) => invoke('profiles:rename', id, name),
  removeProfile: (id) => invoke('profiles:remove', id),
  saveSettings: (patch) => invoke('settings:save', patch),
  saveApiKey: (key) => invoke('settings:apiKey', key),
  testConnection: () => invoke('settings:test'),
  startSession: (input) => invoke('session:start', input),
  submitAnswer: (input) => invoke('session:answer', input),
  finishSession: (sessionId) => invoke('session:finish', sessionId),
  flagQuestion: (questionId, reason) => invoke('question:flag', questionId, reason),
  getWrongQuestions: () => invoke('questions:wrong'),
  getFlaggedQuestions: () => invoke('questions:flagged'),
  updateQuestion: (input) => invoke('question:update', input),
  getTopicDoc: (topicId) => invoke('content:topicDoc', topicId),
  getSessions: () => invoke('sessions:list'),
  exportData: () => invoke('data:export'),
  openDataDir: () => invoke('app:openDataDir'),
  onSessionProgress: (listener: (progress: GenerateProgress) => void) =>
    subscribe<GenerateProgress>('session:progress', listener)
}

contextBridge.exposeInMainWorld('grammarGym', api)
