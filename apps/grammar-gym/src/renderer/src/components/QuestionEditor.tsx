import { useState } from 'react'
import type { Question, QuestionUpdate } from '../../../shared/types'
import { errorMessage, typeLabel } from '../lib'

interface Props {
  question: Question
  onSave: (input: QuestionUpdate) => Promise<void>
  onCancel: () => void
}

export default function QuestionEditor({ question, onSave, onCancel }: Props) {
  const [stem, setStem] = useState(question.stem)
  const [options, setOptions] = useState<string[]>(question.options ?? ['', '', '', ''])
  const [answerIndex, setAnswerIndex] = useState(question.answerIndex ?? 0)
  const [answersText, setAnswersText] = useState((question.answers ?? []).join('\n'))
  const [explanation, setExplanation] = useState(question.explanation)
  const [difficulty, setDifficulty] = useState(question.difficulty)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const updateOption = (index: number, value: string): void => {
    setOptions((current) => current.map((option, optionIndex) => (optionIndex === index ? value : option)))
  }

  const save = async (): Promise<void> => {
    setError(null)

    if (!/_{2,}/.test(stem)) {
      setError('题干必须包含 ____ 空格标记')
      return
    }

    const cleanOptions = options.map((option) => option.trim())
    if (question.type === 'mcq' && cleanOptions.some((option) => !option)) {
      setError('四个选项都不能为空')
      return
    }

    const answers = answersText
      .split(/\n|,/)
      .map((answer) => answer.trim())
      .filter(Boolean)

    if (question.type === 'fill' && answers.length === 0) {
      setError('至少填写一个可接受答案')
      return
    }

    const input: QuestionUpdate = {
      id: question.id,
      stem: stem.trim(),
      options: question.type === 'mcq' ? cleanOptions : null,
      answerIndex: question.type === 'mcq' ? answerIndex : null,
      answers: question.type === 'fill' ? answers : null,
      explanation: explanation.trim(),
      difficulty
    }

    setSaving(true)
    try {
      await onSave(input)
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="editor">
      <div className="editor-top">
        <span className="badge">{typeLabel(question.type)}</span>
        <span className="muted">修正后会自动恢复使用</span>
      </div>

      <label className="field">
        <span>题干</span>
        <textarea
          className="textarea"
          rows={4}
          value={stem}
          onChange={(event) => setStem(event.target.value)}
        />
      </label>

      {question.type === 'mcq' ? (
        <div className="field">
          <span>选项与正确答案</span>
          <div className="editor-options">
            {options.map((option, index) => (
              <div className="editor-option" key={index}>
                <label className="editor-radio">
                  <input
                    type="radio"
                    name={`answer-${question.id}`}
                    checked={answerIndex === index}
                    onChange={() => setAnswerIndex(index)}
                  />
                  <span>{String.fromCharCode(65 + index)}</span>
                </label>
                <input
                  className="text-input"
                  value={option}
                  onChange={(event) => updateOption(index, event.target.value)}
                />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <label className="field">
          <span>可接受答案（每行一个）</span>
          <textarea
            className="textarea"
            rows={3}
            value={answersText}
            onChange={(event) => setAnswersText(event.target.value)}
          />
        </label>
      )}

      <label className="field">
        <span>解析</span>
        <textarea
          className="textarea"
          rows={3}
          value={explanation}
          onChange={(event) => setExplanation(event.target.value)}
        />
      </label>

      <label className="field field-inline">
        <span>难度</span>
        <select
          className="select"
          value={difficulty}
          onChange={(event) => setDifficulty(Number(event.target.value) as Question['difficulty'])}
        >
          <option value={1}>基础</option>
          <option value={2}>中等</option>
          <option value={3}>挑战</option>
        </select>
      </label>

      {error && <p className="form-error">{error}</p>}

      <div className="action-row">
        <button className="primary-button" onClick={() => void save()} disabled={saving}>
          {saving ? '保存中…' : '保存修正'}
        </button>
        <button className="secondary-button" onClick={onCancel} disabled={saving}>
          取消
        </button>
      </div>
    </div>
  )
}
