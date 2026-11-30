import type {
  AnswerResult,
  AppSettings,
  Bootstrap,
  ExportResult,
  FlaggedQuestion,
  GenerateProgress,
  PracticeSession,
  Question,
  QuestionUpdate,
  SessionResult,
  SessionSummary,
  StartSessionInput,
  SubmitAnswerInput,
  WrongQuestion
} from './types'

export interface TopicDoc {
  title: string
  markdown: string
}

export interface GrammarGymApi {
  bootstrap(): Promise<Bootstrap>
  createProfile(name: string): Promise<Bootstrap>
  switchProfile(id: string): Promise<Bootstrap>
  renameProfile(id: string, name: string): Promise<Bootstrap>
  removeProfile(id: string): Promise<Bootstrap>
  saveSettings(patch: Partial<AppSettings>): Promise<Bootstrap>
  saveApiKey(key: string | null): Promise<Bootstrap>
  testConnection(): Promise<{ model: string }>
  startSession(input: StartSessionInput): Promise<PracticeSession>
  submitAnswer(input: SubmitAnswerInput): Promise<AnswerResult>
  finishSession(sessionId: string): Promise<SessionResult>
  flagQuestion(questionId: string, reason: string): Promise<void>
  getWrongQuestions(): Promise<WrongQuestion[]>
  getFlaggedQuestions(): Promise<FlaggedQuestion[]>
  updateQuestion(input: QuestionUpdate): Promise<Question>
  getTopicDoc(topicId: string): Promise<TopicDoc>
  getSessions(): Promise<SessionSummary[]>
  exportData(): Promise<ExportResult | null>
  openDataDir(): Promise<void>
  onSessionProgress(listener: (progress: GenerateProgress) => void): () => void
}
