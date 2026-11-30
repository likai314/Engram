import { useEffect, useState } from 'react'
import type { Bootstrap, FlaggedQuestion, QuestionUpdate } from '../../../shared/types'
import { errorMessage, formatDate, topicName, typeLabel } from '../lib'
import QuestionEditor from './QuestionEditor'
import Stem from './Stem'

interface Props {
  bootstrap: Bootstrap
  onUpdated: () => Promise<void> | void
  onOpenRule: (topicId: string) => void
  onToast: (message: string, kind?: 'ok' | 'error') => void
}

export default function FlaggedPage({ bootstrap, onUpdated, onOpenRule, onToast }: Props) {
  const [items, setItems] = useState<FlaggedQuestion[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<FlaggedQuestion | null>(null)

  const load = async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      setItems(await window.grammarGym.getFlaggedQuestions())
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const save = async (input: QuestionUpdate): Promise<void> => {
    await window.grammarGym.updateQuestion(input)
    setEditing(null)
    await load()
    await onUpdated()
    onToast('题目已修正，之后会重新进入练习。')
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">EDIT MODE</p>
          <h1 className="page-title">待修正题目</h1>
          <p className="page-subtitle">
            这些题被学生标记过，已经暂时隐藏。修正题干、答案或解析后会自动恢复使用。
          </p>
        </div>
        <span className="badge green">{items.length} 道待处理</span>
      </header>

      {loading && <div className="card card-pad muted">正在读取标记…</div>}
      {error && <div className="card card-pad form-error">{error}</div>}

      {!loading && !error && items.length === 0 && (
        <div className="empty-state card card-pad">
          <p className="eyebrow">ALL CLEAR</p>
          <h2>没有待修正的题</h2>
          <p>学生在做题时点“这题有问题”，题目就会出现在这里。</p>
        </div>
      )}

      <div className="wrong-list">
        {items.map((item) => (
          <article className="wrong-card card" key={item.question.id}>
            <div className="wrong-head">
              <div>
                <span className="badge">
                  {topicName(bootstrap.topics, item.question.topicId)}
                </span>
                <span className="muted"> · {typeLabel(item.question.type)}</span>
              </div>
              <span className="muted">{formatDate(item.flaggedAt)}</span>
            </div>

            <Stem text={item.question.stem} />

            <div className="flag-reason">
              <span>学生反馈</span>
              <p>{item.reason || '未填写原因'}</p>
            </div>

            <div className="action-row">
              <button className="primary-button small" onClick={() => setEditing(item)}>
                修正此题
              </button>
              <button
                className="ghost-button"
                onClick={() => onOpenRule(item.question.topicId)}
              >
                查看规则
              </button>
            </div>
          </article>
        ))}
      </div>

      {editing && (
        <div className="modal-overlay" onMouseDown={() => setEditing(null)}>
          <div className="modal editor-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">FIX QUESTION</p>
                <h2>修正题目</h2>
              </div>
              <button className="icon-button" onClick={() => setEditing(null)} aria-label="关闭">
                ×
              </button>
            </div>
            <div className="modal-body">
              <QuestionEditor
                question={editing.question}
                onSave={save}
                onCancel={() => setEditing(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
