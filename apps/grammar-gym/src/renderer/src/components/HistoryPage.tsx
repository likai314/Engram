import { useEffect, useState } from 'react'
import type { Bootstrap, SessionSummary } from '../../../shared/types'
import { errorMessage, formatDate, percentage, topicName } from '../lib'

interface Props {
  bootstrap: Bootstrap
  onPractice: () => void
}

export default function HistoryPage({ bootstrap, onPractice }: Props) {
  const [sessions, setSessions] = useState<SessionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    window.grammarGym
      .getSessions()
      .then((next) => {
        if (active) setSessions(next)
      })
      .catch((loadError) => {
        if (active) setError(errorMessage(loadError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">HISTORY</p>
          <h1 className="page-title">练习记录</h1>
          <p className="page-subtitle">最近完成的练习。未完成的练习不会出现在这里。</p>
        </div>
      </header>

      {loading && <div className="card card-pad muted">正在读取记录…</div>}
      {error && <div className="card card-pad form-error">{error}</div>}

      {!loading && !error && sessions.length === 0 && (
        <div className="empty-state card card-pad">
          <p className="eyebrow">NO SESSIONS</p>
          <h2>还没有练习记录</h2>
          <p>完成第一组练习后，这里会记录你的正确率和主题。</p>
          <button className="primary-button" onClick={onPractice}>
            开始练习
          </button>
        </div>
      )}

      {!loading && sessions.length > 0 && (
        <div className="history-list card">
          <div className="history-head">
            <span>时间</span>
            <span>主题</span>
            <span>正确率</span>
          </div>
          {sessions.map((session) => (
            <div className="history-row" key={session.id}>
              <span className="muted">{formatDate(session.completedAt ?? session.createdAt)}</span>
              <span className="history-topics">
                {session.topics
                  .map((topicId) => topicName(bootstrap.topics, topicId))
                  .join(' · ')}
              </span>
              <span className="history-score">
                <strong>{percentage(session.accuracy)}</strong>
                <span>
                  {session.correct} / {session.total}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
