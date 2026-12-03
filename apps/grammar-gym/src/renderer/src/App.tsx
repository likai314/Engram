import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type {
  AnswerResult,
  Bootstrap,
  GenerateProgress,
  PracticeSession,
  SessionResult,
  StartSessionInput,
  SubmitAnswerInput
} from '../../shared/types'
import type { TopicDoc } from '../../shared/api'
import { cn, errorMessage, type SessionAnswerMap } from './lib'
import HomePage from './components/HomePage'
import PracticeSetup from './components/PracticeSetup'
import SessionPage from './components/SessionPage'
import SummaryPage from './components/SummaryPage'
import WrongBookPage from './components/WrongBookPage'
import HistoryPage from './components/HistoryPage'
import SettingsPage from './components/SettingsPage'
import FlaggedPage from './components/FlaggedPage'
import ProfileModal from './components/ProfileModal'
import RuleModal from './components/RuleModal'

type Page = 'home' | 'practice' | 'session' | 'summary' | 'wrong' | 'history' | 'settings' | 'flagged'
type ToastKind = 'ok' | 'error'

interface Toast {
  message: string
  kind: ToastKind
}

export default function App() {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null)
  const [loading, setLoading] = useState(true)
  const [fatal, setFatal] = useState<string | null>(null)
  const [page, setPage] = useState<Page>('home')
  const [session, setSession] = useState<PracticeSession | null>(null)
  const [summary, setSummary] = useState<SessionResult | null>(null)
  const [answers, setAnswers] = useState<SessionAnswerMap>({})
  const [practicePreset, setPracticePreset] = useState<string[] | null>(null)
  const [progress, setProgress] = useState<GenerateProgress | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const [ruleDoc, setRuleDoc] = useState<TopicDoc | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)

  const showToast = useCallback((message: string, kind: ToastKind = 'ok') => {
    setToast({ message, kind })
  }, [])

  const refresh = useCallback(async () => {
    if (!window.grammarGym) {
      throw new Error('请通过 Electron 启动 Grammar Gym。')
    }
    const next = await window.grammarGym.bootstrap()
    setBootstrap(next)
  }, [])

  useEffect(() => {
    let active = true
    setLoading(true)
    refresh()
      .catch((error) => {
        if (active) setFatal(errorMessage(error))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [refresh])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3600)
    return () => window.clearTimeout(timer)
  }, [toast])

  const startSession = useCallback(
    async (input: StartSessionInput): Promise<void> => {
      setBusy(true)
      setProgress({
        phase: 'checking',
        message: '准备题目…',
        current: 0,
        total: input.count
      })
      const unsubscribe = window.grammarGym.onSessionProgress((next) => setProgress(next))

      try {
        const next = await window.grammarGym.startSession(input)
        setSession(next)
        setSummary(null)
        setAnswers({})
        setPage('session')
        setPracticePreset(null)
        if (next.questions.length < input.count) {
          showToast(`本次准备了 ${next.questions.length} 题。`)
        }
      } catch (error) {
        showToast(errorMessage(error), 'error')
      } finally {
        unsubscribe()
        setBusy(false)
        setProgress(null)
      }
    },
    [showToast]
  )

  const startReview = useCallback(
    (questionIds: string[]): void => {
      if (questionIds.length === 0) return
      void startSession({
        topicIds: [],
        count: questionIds.length,
        difficulty: 0,
        types: ['mcq', 'fill'],
        questionIds
      })
    },
    [startSession]
  )

  const submitAnswer = useCallback(
    async (input: SubmitAnswerInput): Promise<AnswerResult> => {
      const result = await window.grammarGym.submitAnswer(input)
      setAnswers((current) => ({
        ...current,
        [input.questionId]: { userAnswer: input.userAnswer, result }
      }))
      return result
    },
    []
  )

  const finishSession = useCallback(async (): Promise<void> => {
    if (!session) return
    setBusy(true)
    try {
      const result = await window.grammarGym.finishSession(session.id)
      setSummary(result)
      setPage('summary')
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [session, refresh])

  const flagQuestion = useCallback(
    async (questionId: string, reason: string): Promise<void> => {
      await window.grammarGym.flagQuestion(questionId, reason)
      showToast('已记录，这道题之后不会再出现。')
      await refresh()
    },
    [refresh, showToast]
  )

  const applyProfileBootstrap = useCallback((next: Bootstrap): void => {
    setBootstrap(next)
    setSession(null)
    setSummary(null)
    setAnswers({})
    setPracticePreset(null)
    setPage('home')
  }, [])

  const switchProfile = useCallback(
    async (id: string): Promise<boolean> => {
      if (!bootstrap || id === bootstrap.activeProfileId) return true
      if (page === 'session' && !window.confirm('切换账户会退出当前练习，继续？')) return false
      const next = await window.grammarGym.switchProfile(id)
      applyProfileBootstrap(next)
      showToast(`已切换到「${next.activeProfile.name}」`)
      return true
    },
    [bootstrap, page, applyProfileBootstrap, showToast]
  )

  const createProfile = useCallback(
    async (name: string): Promise<boolean> => {
      if (page === 'session' && !window.confirm('新建账户会退出当前练习，继续？')) return false
      const next = await window.grammarGym.createProfile(name)
      applyProfileBootstrap(next)
      showToast(`已创建账户「${next.activeProfile.name}」`)
      return true
    },
    [page, applyProfileBootstrap, showToast]
  )

  const renameProfile = useCallback(
    async (id: string, name: string): Promise<boolean> => {
      const next = await window.grammarGym.renameProfile(id, name)
      setBootstrap(next)
      showToast('账户已重命名')
      return true
    },
    [showToast]
  )

  const removeProfile = useCallback(
    async (id: string): Promise<boolean> => {
      if (!window.confirm('删除这个账户及其全部练习记录？此操作不可撤销。')) return false
      const next = await window.grammarGym.removeProfile(id)
      applyProfileBootstrap(next)
      showToast('账户已删除')
      return true
    },
    [applyProfileBootstrap, showToast]
  )

  const openRule = useCallback(
    async (topicId: string): Promise<void> => {
      try {
        setRuleDoc(await window.grammarGym.getTopicDoc(topicId))
      } catch (error) {
        showToast(errorMessage(error), 'error')
      }
    },
    [showToast]
  )

  const goPractice = useCallback((topicIds?: string[]) => {
    setPracticePreset(topicIds ?? null)
    setPage('practice')
  }, [])

  const exitSession = useCallback((): void => {
    if (!window.confirm('退出本次练习？已经提交的答案会保留，但本次不会计入完成记录。')) {
      return
    }
    setSession(null)
    setAnswers({})
    setSummary(null)
    setPage('home')
    void refresh()
  }, [refresh])

  const navigate = useCallback(
    (nextPage: Page): void => {
      if (page === 'session' && nextPage !== 'session') {
        if (!window.confirm('退出本次练习？已经提交的答案会保留。')) return
        setSession(null)
        setAnswers({})
      }
      if (nextPage === 'practice') {
        setPracticePreset(null)
      }
      if (nextPage === 'home') {
        setSummary(null)
      }
      setPage(nextPage)
    },
    [page]
  )

  const retry = useCallback((): void => {
    setFatal(null)
    setLoading(true)
    refresh()
      .catch((error) => setFatal(errorMessage(error)))
      .finally(() => setLoading(false))
  }, [refresh])

  if (loading) {
    return (
      <div className="boot-screen">
        <div className="spinner" />
        <p>正在打开 Grammar Gym…</p>
      </div>
    )
  }

  if (fatal || !bootstrap) {
    return (
      <div className="boot-screen">
        <p className="eyebrow">STARTUP ERROR</p>
        <h1>启动失败</h1>
        <p className="muted">{fatal ?? '无法加载应用数据。'}</p>
        <button className="primary-button" onClick={retry}>
          重试
        </button>
      </div>
    )
  }

  const stats = bootstrap.stats
  const navItems: Array<{ id: Page; label: string; icon: string; badge?: number }> = [
    { id: 'home', label: '首页', icon: '⌂' },
    { id: 'practice', label: '开始练习', icon: '▶' },
    { id: 'wrong', label: '错题本', icon: '⚑', badge: stats.wrongCount },
    { id: 'history', label: '练习记录', icon: '◷' }
  ]
  if (bootstrap.settings.editMode) {
    navItems.push({ id: 'flagged', label: '待修正', icon: '✎', badge: stats.flaggedCount })
  }
  navItems.push({ id: 'settings', label: '设置', icon: '⚙' })

  const activePage =
    page === 'session' || page === 'summary' ? 'practice' : page

  const renderPage = (): ReactNode => {
    switch (page) {
      case 'practice':
        return (
          <PracticeSetup
            bootstrap={bootstrap}
            initialTopicIds={practicePreset}
            busy={busy}
            onStart={(input) => void startSession(input)}
            onSettings={() => setPage('settings')}
          />
        )
      case 'session':
        return session ? (
          <SessionPage
            bootstrap={bootstrap}
            session={session}
            onSubmit={submitAnswer}
            onFinish={finishSession}
            onExit={exitSession}
            onFlag={flagQuestion}
            onOpenRule={(topicId) => void openRule(topicId)}
          />
        ) : (
          <HomePage
            bootstrap={bootstrap}
            onPractice={() => goPractice()}
            onWrong={() => setPage('wrong')}
            onHistory={() => setPage('history')}
            onSettings={() => setPage('settings')}
          />
        )
      case 'summary':
        return session && summary ? (
          <SummaryPage
            bootstrap={bootstrap}
            session={session}
            summary={summary}
            answers={answers}
            onReview={startReview}
            onPractice={() => goPractice()}
            onHome={() => setPage('home')}
          />
        ) : (
          <HomePage
            bootstrap={bootstrap}
            onPractice={() => goPractice()}
            onWrong={() => setPage('wrong')}
            onHistory={() => setPage('history')}
            onSettings={() => setPage('settings')}
          />
        )
      case 'wrong':
        return (
          <WrongBookPage
            bootstrap={bootstrap}
            onStartReview={startReview}
            onOpenRule={(topicId) => void openRule(topicId)}
            onPractice={() => goPractice()}
          />
        )
      case 'history':
        return <HistoryPage bootstrap={bootstrap} onPractice={() => goPractice()} />
      case 'settings':
        return (
          <SettingsPage
            bootstrap={bootstrap}
            onChanged={(next) => setBootstrap(next)}
            onToast={showToast}
            onOpenProfiles={() => setProfileOpen(true)}
          />
        )
      case 'flagged':
        return (
          <FlaggedPage
            bootstrap={bootstrap}
            onUpdated={refresh}
            onOpenRule={(topicId) => void openRule(topicId)}
            onToast={showToast}
          />
        )
      case 'home':
      default:
        return (
          <HomePage
            bootstrap={bootstrap}
            onPractice={() => goPractice()}
            onWrong={() => setPage('wrong')}
            onHistory={() => setPage('history')}
            onSettings={() => setPage('settings')}
          />
        )
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="80 90 360 330">
              <rect x="108" y="124" width="296" height="212" rx="48" fill="#fff" />
              <path d="M224 320 L144 392 L180 316 Z" fill="#fff" />
              <path
                d="M180 232 L228 280 L328 180"
                fill="none"
                stroke="#1F7A5A"
                strokeWidth="24"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <div>
            <strong>Grammar Gym</strong>
            <span>语法健身房</span>
          </div>
        </div>

        <button className="profile-switch" onClick={() => setProfileOpen(true)}>
          <span className="profile-avatar">
            {bootstrap.activeProfile.name.slice(0, 1).toUpperCase()}
          </span>
          <span className="profile-copy">
            <strong>{bootstrap.activeProfile.name}</strong>
            <small>本地账户</small>
          </span>
          <span className="profile-chevron">⌄</span>
        </button>

        <nav className="nav">
          {navItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className={cn('nav-item', activePage === item.id && 'active')}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span>{bootstrap.hasApiKey ? 'DeepSeek 出题' : '未配置 API Key'}</span>
          <span>v{bootstrap.version}</span>
        </div>
      </aside>

      <main className="main">{renderPage()}</main>

      {ruleDoc && (
        <RuleModal
          title={ruleDoc.title}
          markdown={ruleDoc.markdown}
          onClose={() => setRuleDoc(null)}
        />
      )}

      {profileOpen && (
        <ProfileModal
          bootstrap={bootstrap}
          onClose={() => setProfileOpen(false)}
          onSwitch={switchProfile}
          onCreate={createProfile}
          onRename={renameProfile}
          onRemove={removeProfile}
        />
      )}

      {progress && (
        <div className="generation-overlay">
          <div className="generation-card card">
            <div className="spinner" />
            <h2>{progress.message}</h2>
            <p className="muted">
              {progress.current} / {progress.total}
            </p>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(
                    100,
                    Math.max(0, (progress.current / Math.max(1, progress.total)) * 100)
                  )}%`
                }}
              />
            </div>
            <p className="muted small">
              严格模式会逐题校验答案，可能需要一点时间。请先不要关闭窗口。
            </p>
          </div>
        </div>
      )}

      {toast && <div className={cn('toast', toast.kind)}>{toast.message}</div>}
    </div>
  )
}
