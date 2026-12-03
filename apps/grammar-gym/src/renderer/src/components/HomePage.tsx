import type { CSSProperties } from 'react'
import type { Bootstrap } from '../../../shared/types'
import { findTopic, formatDate, percentage, todayLabel } from '../lib'

interface Props {
  bootstrap: Bootstrap
  onPractice: () => void
  onWrong: () => void
  onHistory: () => void
  onSettings: () => void
}

export default function HomePage({ bootstrap, onPractice, onWrong, onHistory, onSettings }: Props) {
  const { stats, settings } = bootstrap
  const todayPercent = Math.min(
    100,
    Math.round((stats.todayAttempts / Math.max(1, settings.dailyGoal)) * 100)
  )

  const weakTopics = bootstrap.topicStats
    .filter((stat) => stat.attempts > 0 && stat.accuracy !== null)
    .sort((left, right) => (left.accuracy ?? 1) - (right.accuracy ?? 1))
    .map((stat) => ({ stat, topic: findTopic(bootstrap.topics, stat.topicId) }))
    .filter((item) => Boolean(item.topic))
    .slice(0, 3)

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">{todayLabel()}</p>
          <h1 className="page-title">今天练一组语法</h1>
          <p className="page-subtitle">选主题，AI 出题，答案通过独立校验后再给你做。</p>
        </div>
        <button className="primary-button" onClick={onPractice}>
          开始练习
        </button>
      </header>

      {!bootstrap.hasApiKey && (
        <div className="banner">
          <div>
            <strong>还没有配置 DeepSeek API Key</strong>
            <span>练习题目全部由 DeepSeek 生成并通过独立校验，配置 Key 后才能开始。</span>
          </div>
          <button className="secondary-button small" onClick={onSettings}>
            去设置
          </button>
        </div>
      )}

      <section className="hero card">
        <div className="hero-copy">
          <span className="hero-chip">AI 组卷 · 严格校验</span>
          <h2>一组 10 题，10 分钟。</h2>
          <p>
            从语法树里选几个主题，Grammar Gym 会按你的选择生成单选和词形填空题。
            每题都有解析，做错的题自动进入错题本。
          </p>
          <div className="hero-tags">
            <span>单选 + 词形填空</span>
            <span>独立解题校验</span>
            <span>错题自动收集</span>
          </div>
        </div>
        <div className="goal-wrap">
          <div className="goal-ring" style={{ '--progress': `${todayPercent * 3.6}deg` } as CSSProperties}>
            <div className="goal-inner">
              <strong>{stats.todayAttempts}</strong>
              <span>/ {settings.dailyGoal} 题</span>
            </div>
          </div>
          <p>今日目标</p>
        </div>
      </section>

      <section className="stat-grid">
        <div className="stat-card card">
          <span className="stat-label">累计练习</span>
          <strong className="stat-value">{stats.attempts}</strong>
          <span className="stat-note">道题</span>
        </div>
        <div className="stat-card card">
          <span className="stat-label">总正确率</span>
          <strong className="stat-value">{percentage(stats.accuracy)}</strong>
          <span className="stat-note">
            {stats.correct} / {stats.attempts}
          </span>
        </div>
        <button className="stat-card card stat-button" onClick={onWrong}>
          <span className="stat-label">错题本</span>
          <strong className="stat-value">{stats.wrongCount}</strong>
          <span className="stat-note">道待复习</span>
        </button>
        <div className="stat-card card">
          <span className="stat-label">待修正</span>
          <strong className="stat-value">{stats.flaggedCount}</strong>
          <span className="stat-note">道被标记</span>
        </div>
      </section>

      <div className="home-columns">
        <section className="card card-pad">
          <div className="section-head">
            <div>
              <p className="eyebrow">WEAK SPOTS</p>
              <h2>薄弱主题</h2>
            </div>
            <button className="ghost-button" onClick={onPractice}>
              去练
            </button>
          </div>

          {weakTopics.length === 0 ? (
            <div className="empty-inline">
              <p>还没有足够的数据。先完成一组练习，就能看到薄弱点。</p>
            </div>
          ) : (
            <div className="weak-list">
              {weakTopics.map(({ stat, topic }) => (
                <div className="weak-item" key={stat.topicId}>
                  <div className="weak-copy">
                    <strong>{topic?.name}</strong>
                    <span>
                      {topic?.grade} · 练了 {stat.attempts} 题
                    </span>
                  </div>
                  <div className="weak-meter">
                    <div className="progress-bar small">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.round((stat.accuracy ?? 0) * 100)}%` }}
                      />
                    </div>
                    <span>{percentage(stat.accuracy)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card card-pad">
          <div className="section-head">
            <div>
              <p className="eyebrow">RECENT</p>
              <h2>最近练习</h2>
            </div>
            <button className="ghost-button" onClick={onHistory}>
              全部记录
            </button>
          </div>

          {bootstrap.recentSessions.length === 0 ? (
            <div className="empty-inline">
              <p>还没有练习记录。</p>
              <button className="text-button" onClick={onPractice}>
                来做第一组
              </button>
            </div>
          ) : (
            <div className="session-list">
              {bootstrap.recentSessions.map((session) => (
                <div className="session-row" key={session.id}>
                  <div>
                    <strong>
                      {session.topics
                        .map((topicId) => findTopic(bootstrap.topics, topicId)?.name ?? topicId)
                        .join(' · ')}
                    </strong>
                    <span>{formatDate(session.completedAt ?? session.createdAt)}</span>
                  </div>
                  <div className="session-score">
                    <strong>{percentage(session.accuracy)}</strong>
                    <span>
                      {session.correct} / {session.total}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
