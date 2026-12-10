import { useEffect, useMemo, useRef, useState } from 'react'
import { ACTIONS, getAction } from '../../../shared/actions'
import { previewText } from '../../../shared/text'
import type { HistoryEntry, SummaryResult } from '../../../shared/types'
import { copyText, errorText, formatTime, unwrap } from '../lib'
import { Markdown } from './Markdown'

const PAGE_SIZE = 30

interface HistoryViewProps {
  profileId: string
  refreshKey: number
  onNotice: (message: string) => void
}

function plainPreview(markdown: string): string {
  return previewText(
    markdown
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/[*_`>#]/g, '')
      .replace(/\s+/g, ' '),
    110
  )
}

function summaryToText(summary: SummaryResult): string {
  const lines = ['总体判断', summary.overall, '']

  summary.issues.forEach((issue, index) => {
    lines.push(
      `${index + 1}. ${issue.title}`,
      `表现：${issue.problem}`,
      '例子：',
      ...issue.examples.map((example) => `- ${example}`),
      `改法：${issue.fix}`,
      ''
    )
  })

  lines.push('练习重点', ...summary.practice.map((item) => `- ${item}`))
  return lines.join('\n')
}

export function HistoryView({
  profileId,
  refreshKey,
  onNotice
}: HistoryViewProps): React.JSX.Element {
  const [entries, setEntries] = useState<HistoryEntry[]>([])
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [actionId, setActionId] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summary, setSummary] = useState<SummaryResult | null>(null)
  const [summaryError, setSummaryError] = useState<string | null>(null)
  const summaryRequest = useRef(0)

  useEffect(() => {
    summaryRequest.current += 1
    setSummaryOpen(false)
    setSummaryLoading(false)
    setSummary(null)
    setSummaryError(null)
  }, [profileId, refreshKey])

  useEffect(() => {
    if (!summaryOpen) return

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSummaryOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [summaryOpen])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setSelectedId(null)

    window.engram.history
      .list({
        profileId,
        query: debouncedQuery || undefined,
        actionId: actionId || undefined,
        limit: PAGE_SIZE,
        offset: 0
      })
      .then((result) => {
        if (cancelled) return
        try {
          const data = unwrap(result)
          setEntries(data)
          setHasMore(data.length === PAGE_SIZE)
        } catch (err) {
          setError(errorText(err))
          setEntries([])
        }
      })
      .catch((err) => {
        if (!cancelled) setError(errorText(err))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [profileId, debouncedQuery, actionId, refreshKey])

  const selected = useMemo(
    () => entries.find((entry) => entry.id === selectedId) ?? null,
    [entries, selectedId]
  )

  async function loadMore(): Promise<void> {
    if (loadingMore) return
    setLoadingMore(true)
    try {
      const data = unwrap(
        await window.engram.history.list({
          profileId,
          query: debouncedQuery || undefined,
          actionId: actionId || undefined,
          limit: PAGE_SIZE,
          offset: entries.length
        })
      )
      setEntries((current) => [...current, ...data])
      setHasMore(data.length === PAGE_SIZE)
    } catch (err) {
      onNotice(errorText(err))
    } finally {
      setLoadingMore(false)
    }
  }

  async function copy(value: string): Promise<void> {
    const ok = await copyText(value)
    onNotice(ok ? '已复制' : '复制失败')
  }

  async function remove(entry: HistoryEntry): Promise<void> {
    if (!window.confirm('删除这条历史？此操作不可撤销。')) return
    try {
      unwrap(await window.engram.history.remove(entry.id, profileId))
      setEntries((current) => current.filter((item) => item.id !== entry.id))
      setSelectedId(null)
      onNotice('已删除')
    } catch (err) {
      onNotice(errorText(err))
    }
  }

  async function generateSummary(): Promise<void> {
    const request = ++summaryRequest.current
    setSummaryOpen(true)
    setSummaryLoading(true)
    setSummaryError(null)
    setSummary(null)

    try {
      const data = unwrap(await window.engram.summary.generate(profileId))
      if (request !== summaryRequest.current) return
      setSummary(data)
    } catch (err) {
      if (request === summaryRequest.current) setSummaryError(errorText(err))
    } finally {
      if (request === summaryRequest.current) setSummaryLoading(false)
    }
  }

  function showSummary(): void {
    if (summaryLoading || summary || summaryError) {
      setSummaryOpen(true)
      return
    }
    void generateSummary()
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>历史</h1>
          <p className="muted">每个 Profile 的历史独立保存；新记录只包含语法订正和表达润色。</p>
        </div>
        <div className="history-filters">
          <button className="btn btn-ghost btn-sm" onClick={showSummary}>
            {summaryLoading ? '总结中…' : '学习总结'}
          </button>
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索原文或结果…"
          />
          <select
            className="select"
            value={actionId}
            onChange={(event) => setActionId(event.target.value)}
          >
            <option value="">全部动作</option>
            {ACTIONS.map((action) => (
              <option value={action.id} key={action.id}>
                {action.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      {error && <div className="banner banner-error">{error}</div>}

      <div className="history-layout">
        <div className="card history-list">
          {loading ? (
            <div className="skeleton-list">
              <div className="skeleton" />
              <div className="skeleton" />
              <div className="skeleton" />
            </div>
          ) : entries.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">⌘</div>
              <h3>{debouncedQuery || actionId ? '没有匹配的记录' : '还没有历史'}</h3>
              <p className="muted">
                {debouncedQuery || actionId
                  ? '换个关键词或动作筛选试试。'
                  : '新的语法订正和表达润色会记录在这里。在任意应用里选中文字，按菜单快捷键开始。'}
              </p>
            </div>
          ) : (
            <>
              {entries.map((entry) => {
                const action = getAction(entry.actionId)
                return (
                  <button
                    key={entry.id}
                    className={`history-item ${entry.id === selectedId ? 'active' : ''}`}
                    onClick={() => setSelectedId(entry.id)}
                  >
                    <div className="history-item-top">
                      <span className="badge">{action?.label ?? entry.actionId}</span>
                      <span className="history-time">{formatTime(entry.createdAt)}</span>
                    </div>
                    <div className="history-source">{previewText(entry.sourceText, 90)}</div>
                    <div className="history-result">{plainPreview(entry.resultText)}</div>
                  </button>
                )
              })}

              {hasMore && (
                <button className="btn btn-ghost load-more" onClick={() => void loadMore()}>
                  {loadingMore ? '加载中…' : '加载更多'}
                </button>
              )}
            </>
          )}
        </div>

        <div className="card history-detail">
          {selected ? (
            <>
              <div className="detail-header">
                <div>
                  <h2>{getAction(selected.actionId)?.label ?? selected.actionId}</h2>
                  <div className="muted small">
                    {formatTime(selected.createdAt)}
                    {selected.model ? ` · ${selected.model}` : ''}
                  </div>
                </div>
                <div className="detail-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => void copy(selected.sourceText)}>
                    复制原文
                  </button>
                  <button className="btn btn-ghost btn-sm" onClick={() => void copy(selected.resultText)}>
                    复制结果
                  </button>
                  <button className="btn btn-danger btn-sm" onClick={() => void remove(selected)}>
                    删除
                  </button>
                </div>
              </div>

              <div className="detail-section">
                <div className="section-label">原文</div>
                <pre className="source-text">{selected.sourceText}</pre>
              </div>

              <div className="detail-section detail-result">
                <div className="section-label">结果</div>
                <Markdown>{selected.resultText}</Markdown>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-mark">↔</div>
              <h3>选择一条记录</h3>
              <p className="muted">左侧点开一条历史，查看原文和完整结果。</p>
            </div>
          )}
        </div>
      </div>

      {summaryOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSummaryOpen(false)
          }}
        >
          <div
            className="modal summary-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="summary-title"
          >
            <div className="summary-head">
              <div>
                <h2 id="summary-title">学习总结</h2>
                <p className="muted small">
                  {summaryLoading
                    ? '正在分析最近的语法订正和表达润色记录…'
                    : summary
                      ? `基于最近 ${summary.entryCount} 条记录 · ${summary.model} · ${formatTime(summary.generatedAt)}`
                      : '从最近的记录中整理常见问题和练习重点。'}
                </p>
              </div>
              <button
                className="icon-button"
                title="关闭"
                onClick={() => setSummaryOpen(false)}
              >
                ×
              </button>
            </div>

            {summaryError && <div className="banner banner-error">{summaryError}</div>}

            <div className="summary-content">
              {summaryLoading ? (
                <div className="summary-loading">正在生成…</div>
              ) : summary ? (
                <div className="summary-report">
                  <section className="summary-overall">
                    <div className="summary-label">总体判断</div>
                    <p>{summary.overall}</p>
                  </section>

                  {summary.issues.map((issue, index) => (
                    <section className="summary-issue" key={`${issue.title}-${index}`}>
                      <h3>
                        <span className="summary-index">{index + 1}</span>
                        {issue.title}
                      </h3>
                      <div className="summary-row">
                        <span className="summary-label">表现</span>
                        <p>{issue.problem}</p>
                      </div>
                      <div className="summary-row">
                        <span className="summary-label">例子</span>
                        <ul className="summary-examples">
                          {issue.examples.map((example, exampleIndex) => (
                            <li key={`${example}-${exampleIndex}`}>
                              <code>{example}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="summary-row">
                        <span className="summary-label">改法</span>
                        <p>{issue.fix}</p>
                      </div>
                    </section>
                  ))}

                  <section className="summary-practice">
                    <div className="summary-label">练习重点</div>
                    <ul>
                      {summary.practice.map((item, index) => (
                        <li key={`${item}-${index}`}>{item}</li>
                      ))}
                    </ul>
                  </section>
                </div>
              ) : summaryError ? null : (
                <div className="summary-loading">准备生成…</div>
              )}
            </div>

            <div className="form-actions summary-actions">
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => void copy(summary ? summaryToText(summary) : '')}
                disabled={!summary}
              >
                复制总结
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => void generateSummary()}
                disabled={summaryLoading}
              >
                重新生成
              </button>
              <button className="btn btn-primary btn-sm" onClick={() => setSummaryOpen(false)}>
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
