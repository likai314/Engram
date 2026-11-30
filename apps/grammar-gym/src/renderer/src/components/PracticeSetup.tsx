import { useMemo, useState } from 'react'
import type {
  Bootstrap,
  DifficultyFilter,
  QuestionType,
  StartSessionInput,
  Topic
} from '../../../shared/types'
import { cn, difficultyDots, percentage } from '../lib'

interface Props {
  bootstrap: Bootstrap
  initialTopicIds: string[] | null
  busy: boolean
  onStart: (input: StartSessionInput) => void
}

const counts = [5, 10, 15]
const difficulties = [
  { value: 0, label: '混合' },
  { value: 1, label: '基础' },
  { value: 2, label: '中等' },
  { value: 3, label: '挑战' }
] as const

export default function PracticeSetup({ bootstrap, initialTopicIds, busy, onStart }: Props) {
  const demoSet = useMemo(() => new Set(bootstrap.demoTopicIds), [bootstrap.demoTopicIds])
  const allTopics = useMemo(
    () => bootstrap.topics.flatMap((group) => group.topics),
    [bootstrap.topics]
  )

  const isSelectable = (topic: Topic): boolean =>
    topic.available && (!bootstrap.settings.useMock || demoSet.has(topic.id))

  const [selected, setSelected] = useState<string[]>(() => {
    const preset = (initialTopicIds ?? []).filter((id) => {
      const topic = allTopics.find((item) => item.id === id)
      return topic ? isSelectable(topic) : false
    })
    if (preset.length > 0) return preset
    return allTopics.filter(isSelectable).slice(0, 2).map((topic) => topic.id)
  })
  const [count, setCount] = useState(10)
  const [difficulty, setDifficulty] = useState<DifficultyFilter>(0)
  const [types, setTypes] = useState<QuestionType[]>(['mcq', 'fill'])

  const selectedTopics = allTopics.filter((topic) => selected.includes(topic.id))
  const availableCount = allTopics.filter((topic) => topic.available).length

  const toggleTopic = (topic: Topic): void => {
    if (!isSelectable(topic)) return
    setSelected((current) =>
      current.includes(topic.id)
        ? current.filter((id) => id !== topic.id)
        : [...current, topic.id]
    )
  }

  const toggleType = (type: QuestionType): void => {
    setTypes((current) => {
      if (current.includes(type)) {
        return current.length > 1 ? current.filter((item) => item !== type) : current
      }
      return [...current, type]
    })
  }

  const statFor = (topicId: string) =>
    bootstrap.topicStats.find((stat) => stat.topicId === topicId)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">PRACTICE SETUP</p>
          <h1 className="page-title">选择练习主题</h1>
          <p className="page-subtitle">可以多选。每个主题都会按你的题量分配题目。</p>
        </div>
      </header>

      {bootstrap.settings.useMock && (
        <div className="banner compact">
          <div>
            <strong>演示模式</strong>
            <span>
              当前只有 {bootstrap.demoTopicIds.length} 个主题带示例题。配置 API Key 后可解锁全部{' '}
              {availableCount} 个主题。
            </span>
          </div>
        </div>
      )}

      <div className="setup-layout">
        <div className="topic-groups">
          {bootstrap.topics.map((group) => {
            const groupTopics = group.topics
            if (groupTopics.length === 0) return null
            return (
              <section className="card card-pad" key={group.id}>
                <div className="section-head tight">
                  <div>
                    <p className="eyebrow">{group.id.toUpperCase()}</p>
                    <h2>{group.name}</h2>
                  </div>
                </div>
                <div className="topic-grid">
                  {groupTopics.map((topic) => {
                    const selectedTopic = selected.includes(topic.id)
                    const selectable = isSelectable(topic)
                    const stat = statFor(topic.id)
                    const needsKey = bootstrap.settings.useMock && topic.available && !demoSet.has(topic.id)

                    return (
                      <button
                        type="button"
                        key={topic.id}
                        className={cn(
                          'topic-card',
                          selectedTopic && 'selected',
                          !selectable && 'disabled'
                        )}
                        onClick={() => toggleTopic(topic)}
                        disabled={!selectable}
                      >
                        <span className="topic-check">{selectedTopic ? '✓' : ''}</span>
                        <span className="topic-main">
                          <span className="topic-head">
                            <strong>{topic.name}</strong>
                            <span className="badge">{topic.grade}</span>
                          </span>
                          <span className="topic-summary">{topic.summary}</span>
                          <span className="topic-meta">
                            <span>{difficultyDots(topic.difficulty)}</span>
                            {stat && stat.attempts > 0 ? (
                              <span>正确率 {percentage(stat.accuracy)}</span>
                            ) : (
                              <span>还没练过</span>
                            )}
                          </span>
                          {!topic.available && <span className="topic-lock">即将上线</span>}
                          {needsKey && <span className="topic-lock">需 API Key</span>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        <aside className="setup-panel card card-pad">
          <div className="section-head tight">
            <div>
              <p className="eyebrow">SESSION</p>
              <h2>本次练习</h2>
            </div>
            <span className="badge green">{selected.length} 个主题</span>
          </div>

          {selectedTopics.length === 0 ? (
            <p className="muted">从左边选择至少一个主题。</p>
          ) : (
            <div className="selected-chips">
              {selectedTopics.map((topic) => (
                <span className="chip" key={topic.id}>
                  {topic.name}
                  <button
                    type="button"
                    className="chip-remove"
                    onClick={() => toggleTopic(topic)}
                    aria-label={`移除 ${topic.name}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="field">
            <span>题量</span>
            <div className="segmented">
              {counts.map((value) => (
                <button
                  type="button"
                  key={value}
                  className={cn('segment', count === value && 'active')}
                  onClick={() => setCount(value)}
                >
                  {value} 题
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>难度</span>
            <div className="segmented wrap">
              {difficulties.map((item) => (
                <button
                  type="button"
                  key={item.value}
                  className={cn('segment', difficulty === item.value && 'active')}
                  onClick={() => setDifficulty(item.value)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span>题型</span>
            <label className="check-line">
              <input
                type="checkbox"
                checked={types.includes('mcq')}
                onChange={() => toggleType('mcq')}
              />
              单项选择
            </label>
            <label className="check-line">
              <input
                type="checkbox"
                checked={types.includes('fill')}
                onChange={() => toggleType('fill')}
              />
              词形填空
            </label>
          </div>

          <div className="panel-note">
            <strong>严格模式已开启</strong>
            <p>AI 出题后会再做一轮独立解题校验，答案不一致的题不会进入练习。</p>
          </div>

          <button
            className="primary-button wide"
            disabled={busy || selected.length === 0 || types.length === 0}
            onClick={() =>
              onStart({
                topicIds: selected,
                count,
                difficulty,
                types
              })
            }
          >
            {busy ? '准备题目中…' : `开始练习 · ${count} 题`}
          </button>
        </aside>
      </div>
    </div>
  )
}
