import { useEffect, useMemo, useState } from 'react'
import type { Bootstrap, WrongQuestion } from '../../../shared/types'
import { formatCorrectAnswer, formatUserAnswer } from '../../../shared/grade'
import { errorMessage, formatDate, topicName } from '../lib'
import Stem from './Stem'

interface Props {
  bootstrap: Bootstrap
  onStartReview: (questionIds: string[]) => void
  onOpenRule: (topicId: string) => void
  onPractice: () => void
}

export default function WrongBookPage({
  bootstrap,
  onStartReview,
  onOpenRule,
  onPractice
}: Props) {
  const [items, setItems] = useState<WrongQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  useEffect(() => {
    let active = true
    setLoading(true)
    window.grammarGym
      .getWrongQuestions()
      .then((next) => {
        if (active) setItems(next)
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

  const topics = useMemo(() => {
    const ids = Array.from(new Set(items.map((item) => item.question.topicId)))
    return ids.map((id) => ({ id, name: topicName(bootstrap.topics, id) }))
  }, [items, bootstrap.topics])

  const filtered = filter === 'all' ? items : items.filter((item) => item.question.topicId === filter)

  const toggleExpanded = (id: string): void => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">MISTAKES</p>
          <h1 className="page-title">错题本</h1>
          <p className="page-subtitle">按每道题最近一次作答统计。重练后再答对，就会从这里消失。</p>
        </div>
        <button
          className="primary-button"
          disabled={filtered.length === 0}
          onClick={() => onStartReview(filtered.map((item) => item.question.id))}
        >
          重练错题（{filtered.length}）
        </button>
      </header>

      {loading && <div className="card card-pad muted">正在读取错题…</div>}
      {error && <div className="card card-pad form-error">{error}</div>}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state card card-pad">
          <p className="eyebrow">ALL CLEAR</p>
          <h2>还没有错题</h2>
          <p>做完一组练习后，答错的题会自动出现在这里。</p>
          <button className="primary-button" onClick={onPractice}>
            去练习
          </button>
        </div>
      )}

      {!loading && items.length > 0 && (
        <>
          <div className="filter-row">
            <label className="field field-inline">
              <span>筛选主题</span>
              <select
                className="select"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option value="all">全部（{items.length}）</option>
                {topics.map((topic) => (
                  <option value={topic.id} key={topic.id}>
                    {topic.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="wrong-list">
            {filtered.map((item) => {
              const question = item.question
              const isExpanded = expanded.has(question.id)
              return (
                <article className="wrong-card card" key={question.id}>
                  <div className="wrong-head">
                    <span className="badge">{topicName(bootstrap.topics, question.topicId)}</span>
                    <span className="muted">{formatDate(item.createdAt)}</span>
                  </div>
                  <Stem text={question.stem} />
                  <div className="answer-compare">
                    <div>
                      <span>上次答案</span>
                      <strong className="wrong-text">
                        {formatUserAnswer(question, item.userAnswer)}
                      </strong>
                    </div>
                    <div>
                      <span>正确答案</span>
                      <strong className="correct-text">{formatCorrectAnswer(question)}</strong>
                    </div>
                  </div>

                  {isExpanded && <p className="explanation">{question.explanation}</p>}

                  <div className="action-row">
                    <button className="ghost-button" onClick={() => toggleExpanded(question.id)}>
                      {isExpanded ? '收起解析' : '查看解析'}
                    </button>
                    <button className="ghost-button" onClick={() => onOpenRule(question.topicId)}>
                      查看规则
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
