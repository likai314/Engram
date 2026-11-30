import type { CSSProperties } from 'react'
import type { Bootstrap, PracticeSession, SessionResult } from '../../../shared/types'
import { formatCorrectAnswer, formatUserAnswer } from '../../../shared/grade'
import { formatDuration, percentage, topicName, type SessionAnswerMap } from '../lib'
import Stem from './Stem'

interface Props {
  bootstrap: Bootstrap
  session: PracticeSession
  summary: SessionResult
  answers: SessionAnswerMap
  onReview: (questionIds: string[]) => void
  onPractice: () => void
  onHome: () => void
}

export default function SummaryPage({
  bootstrap,
  session,
  summary,
  answers,
  onReview,
  onPractice,
  onHome
}: Props) {
  const percent = Math.round((summary.accuracy ?? 0) * 100)
  const wrongQuestions = session.questions.filter(
    (question) => answers[question.id] && !answers[question.id].result.correct
  )
  const weakTopics = summary.weakTopics
    .filter((topic) => topic.attempts > 0)
    .map((topic) => ({ ...topic, name: topicName(bootstrap.topics, topic.topicId) }))

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">SESSION COMPLETE</p>
          <h1 className="page-title">练习完成</h1>
          <p className="page-subtitle">
            {summary.correct} / {summary.total} 题正确 · 用时 {formatDuration(summary.durationMs)}
          </p>
        </div>
        <button className="secondary-button" onClick={onHome}>
          返回首页
        </button>
      </header>

      <section className="summary-hero card">
        <div
          className="score-ring"
          style={{ '--score': `${percent * 3.6}deg` } as CSSProperties}
        >
          <div className="score-inner">
            <strong>{percent}%</strong>
            <span>正确率</span>
          </div>
        </div>
        <div className="summary-copy">
          <h2>
            {percent >= 90
              ? '这组很稳。'
              : percent >= 70
                ? '大部分掌握了。'
                : '有值得回看的地方。'}
          </h2>
          <p>
            本组共 {summary.total} 题，答对 {summary.correct} 题。
            {summary.total > summary.correct
              ? '错题已经进入错题本，之后可以重练。'
              : '全部答对，可以换一组或挑战更高难度。'}
          </p>
          <div className="summary-stats">
            <div>
              <strong>{summary.correct}</strong>
              <span>答对</span>
            </div>
            <div>
              <strong>{summary.total - summary.correct}</strong>
              <span>答错</span>
            </div>
            <div>
              <strong>{formatDuration(summary.durationMs)}</strong>
              <span>用时</span>
            </div>
          </div>
        </div>
      </section>

      <div className="home-columns">
        <section className="card card-pad">
          <div className="section-head tight">
            <div>
              <p className="eyebrow">TOPICS</p>
              <h2>本组主题</h2>
            </div>
          </div>
          <div className="weak-list">
            {weakTopics.map((topic) => (
              <div className="weak-item" key={topic.topicId}>
                <div className="weak-copy">
                  <strong>{topic.name}</strong>
                  <span>
                    {topic.correct} / {topic.attempts} 正确
                  </span>
                </div>
                <div className="weak-meter">
                  <div className="progress-bar small">
                    <div
                      className="progress-fill"
                      style={{ width: `${Math.round((topic.accuracy ?? 0) * 100)}%` }}
                    />
                  </div>
                  <span>{percentage(topic.accuracy)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card card-pad">
          <div className="section-head tight">
            <div>
              <p className="eyebrow">NEXT</p>
              <h2>接下来</h2>
            </div>
          </div>
          <div className="next-actions">
            <button
              className="primary-button"
              onClick={() => onReview(wrongQuestions.map((question) => question.id))}
              disabled={wrongQuestions.length === 0}
            >
              重练错题（{wrongQuestions.length}）
            </button>
            <button className="secondary-button" onClick={onPractice}>
              再练一组
            </button>
          </div>
          <p className="muted small">
            错题重练会保持原题，方便你比较这次的思路和上次有什么不同。
          </p>
        </section>
      </div>

      {wrongQuestions.length > 0 && (
        <section className="card card-pad">
          <div className="section-head tight">
            <div>
              <p className="eyebrow">REVIEW</p>
              <h2>错题回顾</h2>
            </div>
          </div>
          <div className="wrong-list">
            {wrongQuestions.map((question) => {
              const answer = answers[question.id]
              return (
                <article className="wrong-card" key={question.id}>
                  <div className="wrong-head">
                    <span className="badge">{topicName(bootstrap.topics, question.topicId)}</span>
                    <span className="muted">{question.type === 'mcq' ? '单选题' : '词形填空'}</span>
                  </div>
                  <Stem text={question.stem} />
                  <div className="answer-compare">
                    <div>
                      <span>你的答案</span>
                      <strong className="wrong-text">
                        {formatUserAnswer(question, answer?.userAnswer ?? '')}
                      </strong>
                    </div>
                    <div>
                      <span>正确答案</span>
                      <strong className="correct-text">{formatCorrectAnswer(question)}</strong>
                    </div>
                  </div>
                  <p className="explanation">{question.explanation}</p>
                </article>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
