export type Grade = '高一' | '高二' | '高三'
export type QuestionType = 'mcq' | 'fill'
export type QuestionStatus = 'verified' | 'flagged' | 'corrected'
export type QuestionSource = 'ai' | 'seed'
export type Difficulty = 1 | 2 | 3
export type DifficultyFilter = 0 | 1 | 2 | 3

export interface Profile {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface Topic {
  id: string
  name: string
  grade: Grade
  difficulty: Difficulty
  summary: string
  doc: string
  tags: string[]
  available: boolean
}

export interface TopicGroup {
  id: string
  name: string
  topics: Topic[]
}

export interface Question {
  id: string
  topicId: string
  type: QuestionType
  difficulty: Difficulty
  stem: string
  options: string[] | null
  answerIndex: number | null
  answers: string[] | null
  explanation: string
  source: QuestionSource
  status: QuestionStatus
  version: number
  createdAt: string
  updatedAt: string
}

export interface AppSettings {
  baseUrl: string
  model: string
  useMock: boolean
  editMode: boolean
  dailyGoal: number
}

export interface TopicStat {
  topicId: string
  attempts: number
  correct: number
  accuracy: number | null
}

export interface OverallStats {
  attempts: number
  correct: number
  accuracy: number | null
  wrongCount: number
  flaggedCount: number
  todayAttempts: number
}

export interface SessionSummary {
  id: string
  topics: string[]
  createdAt: string
  completedAt: string | null
  total: number
  correct: number
  accuracy: number | null
}

export interface Bootstrap {
  topics: TopicGroup[]
  profiles: Profile[]
  activeProfileId: string
  activeProfile: Profile
  settings: AppSettings
  hasApiKey: boolean
  stats: OverallStats
  topicStats: TopicStat[]
  recentSessions: SessionSummary[]
  demoTopicIds: string[]
  version: string
  dataDir: string
}

export interface StartSessionInput {
  topicIds: string[]
  count: number
  difficulty: DifficultyFilter
  types: QuestionType[]
  questionIds?: string[]
}

export interface PracticeSession {
  id: string
  topics: string[]
  questions: Question[]
  createdAt: string
  mode: 'practice' | 'review'
  requestedCount: number
}

export interface SubmitAnswerInput {
  sessionId: string
  questionId: string
  userAnswer: string
}

export interface AnswerResult {
  correct: boolean
  correctAnswer: string
  explanation: string
}

export interface SessionResult {
  sessionId: string
  total: number
  answered: number
  correct: number
  accuracy: number | null
  durationMs: number
  weakTopics: TopicStat[]
}

export interface WrongQuestion {
  question: Question
  userAnswer: string
  createdAt: string
}

export interface FlaggedQuestion {
  question: Question
  reason: string | null
  flaggedAt: string
}

export interface GenerateProgress {
  phase: 'checking' | 'generating' | 'verifying' | 'saving' | 'done'
  message: string
  current: number
  total: number
}

export interface QuestionUpdate {
  id: string
  stem: string
  options: string[] | null
  answerIndex: number | null
  answers: string[] | null
  explanation: string
  difficulty: Difficulty
}

export interface ErrorPayload {
  code: string
  message: string
}

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorPayload }

export interface ExportResult {
  path: string
}
