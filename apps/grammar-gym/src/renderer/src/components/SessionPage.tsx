import { useEffect, useRef, useState } from 'react'
import type {
  AnswerResult,
  Bootstrap,
  PracticeSession,
  SubmitAnswerInput
} from '../../../shared/types'
import {
  cn,
  difficultyDots,
  errorMessage,
  findTopic,
  isEditableTarget,
  typeLabel
} from '../lib'
import Stem from './Stem'

interface Props {
  bootstrap: Bootstrap
  session: PracticeSession
  onSubmit: (input: SubmitAnswerInput) => Promise<AnswerResult>
  onFinish: () => Promise<void> | void
  onExit: () => void
  onFlag: (questionId: string, reason: string) => Promise<void>
  onOpenRule: (topicId: string) => void
}

export default function SessionPage({
  bootstrap,
  session,
  onSubmit,
  onFinish,
  onExit,
  onFlag,
  onOpenRule
}: Props) {
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [fill, setFill] = useState('')
  const [result, setResult] = useState<AnswerResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [flagOpen, setFlagOpen] = useState(false)
  const [flagReason, setFlagReason] = useState('')
  const [flagSubmitted, setFlagSubmitted] = useState(false)
  const fillInputRef = useRef<HTMLInputElement>(null)

  const question = session.questions[index]
  const topic = question ? findTopic(bootstrap.topics, question.topicId) : null

  useEffect(() => {
    setSelected(null)
    setFill('')
    setResult(null)
    setError(null)
    setFlagOpen(false)
    setFlagReason('')
    setFlagSubmitted(false)
  }, [index])

  const submit = async (): Promise<void> => {
    if (!question || result || submitting) return
    const userAnswer = question.type === 'mcq' ? selected : fill.trim()
    if (!userAnswer) {
      setError(question.type === 'mcq' ? '先选择一个选项' : '先填写答案')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const answerResult = await onSubmit({
        sessionId: session.id,
        questionId: question.id,
        userAnswer
      })
      setResult(answerResult)
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  const next = async (): Promise<void> => {
    if (!result || finishing) return
    if (index < session.questions.length - 1) {
      setIndex((current) => current + 1)
      return
    }

    setFinishing(true)
    setError(null)
    try {
      await onFinish()
    } catch (finishError) {
      setError(errorMessage(finishError))
      setFinishing(false)
    }
  }

  const flag = async (): Promise<void> => {
    if (!question) return
    try {
      await onFlag(question.id, flagReason)
      setFlagOpen(false)
      setFlagSubmitted(true)
    } catch (flagError) {
      setError(errorMessage(flagError))
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (flagOpen) return

      if (!result) {
        if (event.key === 'Enter' && event.target === fillInputRef.current) {
          if (event.isComposing) return
          event.preventDefault()
          void submit()
          return
        }
        if (isEditableTarget(event.target)) return

        if (question?.type === 'mcq' && /^[1-4]$/.test(event.key)) {
          setSelected(String(Number(event.key) - 1))
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          void submit()
        }
        return
      }

      // Electron keeps focus on the disabled fill input after submitting,
      // so Enter still needs to advance here.
      if (event.key === 'Enter') {
        if (event.target instanceof HTMLButtonElement && !event.target.disabled) return
        event.preventDefault()
        void next()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [flagOpen, result, question, selected, fill, submitting, finishing, index])

  if (!question) {
    return (
      <div className="page">
        <div className="empty-state card card-pad">题目加载失败，请返回首页重新开始。</div>
      </div>
    )
  }

  const progress = ((index + 1) / session.questions.length) * 100
  const correctIndex = question.answerIndex

  return (
    <div className="page session-page">
      <div className="session-top">
        <button className="ghost-button" onClick={onExit}>
          ← 退出
        </button>
        <div className="session-progress">
          <span>
            第 {index + 1} / {session.questions.length} 题
          </span>
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <span className="badge">{session.mode === 'review' ? '错题重练' : '练习'}</span>
      </div>

      <div className="session-layout">
        <article className="question-card card">
          <div className="question-meta">
            <div>
              <span className="question-topic">{topic?.name ?? question.topicId}</span>
              <span className="muted"> · {topic?.grade ?? ''}</span>
            </div>
            <div className="question-tags">
              <span className="badge">{typeLabel(question.type)}</span>
              <span className="badge">{difficultyDots(question.difficulty)}</span>
              <span className={cn('badge', question.source === 'ai' ? 'green' : '')}>
                {question.source === 'ai' ? 'AI 生成 · 已校验' : '演示题'}
              </span>
            </div>
          </div>

          <Stem text={question.stem} />

          {question.type === 'mcq' ? (
            <div className="options">
              {(question.options ?? []).map((option, optionIndex) => {
                const isSelected = selected === String(optionIndex)
                const isCorrect = Boolean(result) && correctIndex === optionIndex
                const isWrong = Boolean(result && isSelected && !result?.correct)
                return (
                  <button
                    type="button"
                    key={optionIndex}
                    className={cn(
                      'option',
                      isSelected && !result && 'selected',
                      isCorrect && 'correct',
                      isWrong && 'wrong'
                    )}
                    onClick={() => {
                      if (!result) {
                        setSelected(String(optionIndex))
                        setError(null)
                      }
                    }}
                    disabled={Boolean(result) || submitting}
                  >
                    <span className="option-index">{String.fromCharCode(65 + optionIndex)}</span>
                    <span className="option-text">{option}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="fill-wrap">
              <input
                ref={fillInputRef}
                className="fill-input"
                value={fill}
                onChange={(event) => {
                  setFill(event.target.value)
                  setError(null)
                }}
                placeholder="填写正确形式"
                disabled={Boolean(result) || submitting}
                autoFocus
              />
              <span className="fill-hint">根据括号中的提示词填空</span>
            </div>
          )}

          {error && <p className="form-error">{error}</p>}

          {!result ? (
            <div className="question-actions">
              <button
                className="primary-button"
                onClick={() => void submit()}
                disabled={submitting || (question.type === 'mcq' ? !selected : !fill.trim())}
              >
                {submitting ? '提交中…' : '提交答案'}
              </button>
              <span className="key-hint">
                {question.type === 'mcq' ? '快捷键：1—4 选择，Enter 提交' : '快捷键：Enter 提交'}
              </span>
            </div>
          ) : (
            <div className={cn('feedback', result.correct ? 'correct' : 'wrong')}>
              <div className="feedback-head">
                <strong>{result.correct ? '回答正确' : '回答错误'}</strong>
                <span className="feedback-answer">正确答案：{result.correctAnswer}</span>
              </div>
              <p className="feedback-explanation">{result.explanation}</p>
              {flagSubmitted && <p className="flag-note">已记录，这道题之后不会再出现。</p>}

              <div className="action-row">
                <button
                  className="primary-button"
                  onClick={() => void next()}
                  disabled={finishing}
                >
                  {finishing
                    ? '正在整理结果…'
                    : index < session.questions.length - 1
                      ? '下一题'
                      : '完成练习'}
                </button>
                <button className="secondary-button" onClick={() => onOpenRule(question.topicId)}>
                  查看规则
                </button>
                <button
                  className="ghost-button"
                  onClick={() => setFlagOpen(true)}
                  disabled={flagSubmitted}
                >
                  {flagSubmitted ? '已标记' : '这题有问题'}
                </button>
              </div>
            </div>
          )}
        </article>

        <p className="session-footnote">
          {question.source === 'ai'
            ? '严格模式：本题答案已由独立解题校验确认。遇到仍有争议的题，点“这题有问题”。'
            : '演示题来自内置题库。遇到有争议的题，点“这题有问题”。'}
        </p>
      </div>

      {flagOpen && (
        <div className="modal-overlay" onMouseDown={() => setFlagOpen(false)}>
          <div className="modal small-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="eyebrow">REPORT</p>
                <h2>这题有什么问题？</h2>
              </div>
              <button className="icon-button" onClick={() => setFlagOpen(false)} aria-label="关闭">
                ×
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                标记后这道题会从练习中隐藏，等待家长或老师在“待修正”里处理。
              </p>
              <textarea
                className="textarea"
                rows={4}
                value={flagReason}
                onChange={(event) => setFlagReason(event.target.value)}
                placeholder="例如：答案不对、题干有歧义、两个选项都正确…"
              />
              <div className="action-row">
                <button className="primary-button" onClick={() => void flag()}>
                  提交标记
                </button>
                <button className="secondary-button" onClick={() => setFlagOpen(false)}>
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
