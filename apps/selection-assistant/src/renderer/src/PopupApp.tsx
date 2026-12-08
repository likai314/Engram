import { useEffect, useMemo, useRef, useState } from 'react'
import {
  actionsForLanguage,
  DEFAULT_MENU_SHORTCUT,
  getAction
} from '../../shared/actions'
import { extractCorrection } from '../../shared/markdown'
import {
  classifyInput,
  defaultActionForText,
  detectLanguage,
  MAX_INPUT_CHARS
} from '../../shared/text'
import type { PopupOpenPayload, RunResult } from '../../shared/types'
import { DiffView } from './components/DiffView'
import { Markdown } from './components/Markdown'
import {
  copyText,
  errorFromIpc,
  errorText,
  isApiConfigError,
  newRequestId
} from './lib'

const LANGUAGE_LABELS: Record<string, string> = {
  en: '英文',
  zh: '中文',
  mixed: '混合',
  unknown: '未识别'
}

const KIND_LABELS: Record<string, string> = {
  word: '单词',
  sentence: '句子',
  paragraph: '段落'
}

export default function PopupApp(): React.JSX.Element {
  const [text, setText] = useState('')
  const [result, setResult] = useState('')
  const [activeAction, setActiveAction] = useState<string | null>(null)
  const [streaming, setStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [runResult, setRunResult] = useState<RunResult | null>(null)
  const [profileId, setProfileId] = useState<string | null>(null)
  const [profileName, setProfileName] = useState('')
  const [menuShortcut, setMenuShortcut] = useState(DEFAULT_MENU_SHORTCUT)
  const [copiedMode, setCopiedMode] = useState<'corrected' | 'all' | null>(null)

  const requestRef = useRef<string | null>(null)
  const lastPayloadRef = useRef<string | null>(null)
  const pendingAutoRef = useRef<{ action: string; text: string } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const textRef = useRef('')

  const language = useMemo(() => detectLanguage(text), [text])
  const kind = useMemo(() => classifyInput(text), [text])
  const actions = useMemo(() => actionsForLanguage(language), [language])
  const activeMeta = activeAction ? getAction(activeAction) : null
  const isCorrection =
    Boolean(runResult) &&
    (activeAction === 'grammar' ||
      activeAction === 'polish' ||
      activeAction === 'polite') &&
    Boolean(result)

  function correctionTargetTitles(): string[] {
    if (activeAction === 'grammar') return ['改后', '修正后']
    if (activeAction === 'polite') return ['客气版', '客气用语']
    return ['润色后', '润色']
  }

  function correctionCopy(): { corrected: string; withNotes: string } | null {
    if (!isCorrection || !result) return null
    const parts = extractCorrection(result, correctionTargetTitles())
    if (!parts.corrected) return null
    return { corrected: parts.corrected, withNotes: parts.withNotes || parts.corrected }
  }

  async function run(actionId: string, sourceOverride?: string): Promise<void> {
    const source = (sourceOverride ?? textRef.current).trim()
    if (!source) {
      setError('先选中或粘贴一段文字。')
      setErrorCode('EMPTY_INPUT')
      return
    }
    if (source.length > MAX_INPUT_CHARS) {
      setError(`选中内容超过 ${MAX_INPUT_CHARS.toLocaleString()} 字符，请缩小范围。`)
      setErrorCode('INPUT_TOO_LONG')
      return
    }
    if (!profileId) {
      setError('还没有 Profile。打开主窗口创建一个。')
      setErrorCode('PROFILE_NOT_FOUND')
      return
    }

    if (requestRef.current) {
      void window.engram.llm.abort(requestRef.current)
    }

    const requestId = newRequestId()
    requestRef.current = requestId
    setActiveAction(actionId)
    setResult('')
    setRunResult(null)
    setStreaming(true)
    setError(null)
    setErrorCode(null)
    setCopiedMode(null)

    try {
      const response = await window.engram.llm.run({
        requestId,
        profileId,
        actionId,
        text: source
      })

      if (requestRef.current !== requestId) return

      if (!response.ok) {
        setError(errorText(errorFromIpc(response.error)))
        setErrorCode(response.error.code)
        setStreaming(false)
        requestRef.current = null
        return
      }

      setRunResult(response.data)
      setResult(response.data.resultText)
      setStreaming(false)
      requestRef.current = null
    } catch (err) {
      if (requestRef.current !== requestId) return
      setError(errorText(err))
      setErrorCode(null)
      setStreaming(false)
      requestRef.current = null
    }
  }

  const runRef = useRef(run)
  runRef.current = run

  function applyPayload(payload: PopupOpenPayload): void {
    if (lastPayloadRef.current === payload.id) return
    lastPayloadRef.current = payload.id

    if (requestRef.current) {
      void window.engram.llm.abort(requestRef.current)
      requestRef.current = null
    }

    setText(payload.text)
    textRef.current = payload.text
    setResult('')
    setRunResult(null)
    setActiveAction(null)
    setStreaming(false)
    setError(payload.error)
    setErrorCode(payload.error ? 'CAPTURE_FAILED' : null)
    setCopiedMode(null)

    const actionToRun = payload.autoAction ?? defaultActionForText(payload.text)
    if (actionToRun && payload.text.trim() && !payload.error) {
      if (profileId) {
        void run(actionToRun, payload.text)
      } else {
        pendingAutoRef.current = { action: actionToRun, text: payload.text }
      }
    } else {
      pendingAutoRef.current = null
    }
  }

  const applyPayloadRef = useRef(applyPayload)
  applyPayloadRef.current = applyPayload

  useEffect(() => {
    const card = cardRef.current
    if (!card) return

    let frame = 0
    let lastHeight = 0

    const report = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const height = Math.ceil(card.getBoundingClientRect().height + 20)
        if (Math.abs(height - lastHeight) < 2) return
        lastHeight = height
        void window.engram.popup.resize(height)
      })
    }

    const observer = new ResizeObserver(report)
    observer.observe(card)
    report()

    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    window.engram.bootstrap().then((response) => {
      if (cancelled) return
      if (!response.ok) {
        setError(errorText(errorFromIpc(response.error)))
        return
      }
      const active = response.data.profiles.find(
        (profile) => profile.id === response.data.activeProfileId
      )
      if (active) {
        setProfileId(active.id)
        setProfileName(active.name)
      }
      setMenuShortcut(response.data.global.menuShortcut || DEFAULT_MENU_SHORTCUT)
    })

    const unsubscribeOpen = window.engram.popup.onOpen((payload) => {
      applyPayloadRef.current(payload)
    })

    const unsubscribeChunks = window.engram.llm.onChunk((chunk) => {
      if (chunk.requestId !== requestRef.current) return
      setResult((current) => current + chunk.delta)
    })

    window.engram.popup.consume().then((response) => {
      if (cancelled) return
      if (response.ok && response.data) applyPayloadRef.current(response.data)
    })

    return () => {
      cancelled = true
      unsubscribeOpen()
      unsubscribeChunks()
      if (requestRef.current) {
        void window.engram.llm.abort(requestRef.current)
        requestRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (!profileId) return
    const pending = pendingAutoRef.current
    if (!pending) return
    pendingAutoRef.current = null
    void runRef.current(pending.action, pending.text)
  }, [profileId])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        event.preventDefault()
        void window.engram.popup.close()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!copiedMode) return
    const timer = setTimeout(() => setCopiedMode(null), 1600)
    return () => clearTimeout(timer)
  }, [copiedMode])

  function changeText(value: string): void {
    setText(value)
    textRef.current = value
  }

  async function copyCorrected(): Promise<void> {
    const parts = correctionCopy()
    if (!parts) return
    if (await copyText(parts.corrected)) setCopiedMode('corrected')
  }

  async function copyAll(): Promise<void> {
    if (!result) return
    const value = isCorrection ? (correctionCopy()?.withNotes ?? result) : result
    if (await copyText(value)) setCopiedMode('all')
  }

  function openMain(): void {
    const page = isApiConfigError(errorCode ? errorFromIpc({ code: errorCode, message: '' }) : null)
      ? 'settings'
      : 'history'
    void window.engram.popup.openMain(page)
  }

  return (
    <div className="popup-root">
      <div className="popup-card" ref={cardRef}>
        <header className="popup-header">
          <div className="popup-brand">
            <span className="drag-grip" aria-hidden="true">
              ⋮⋮
            </span>
            <span className="brand-dot" aria-hidden="true">✦</span>
            <span className="popup-title">Selection Assistant</span>
            <span className="chip">{LANGUAGE_LABELS[language]}</span>
            <span className="chip">{KIND_LABELS[kind]}</span>
          </div>
          <div className="popup-header-right">
            {profileName && <span className="popup-profile">{profileName}</span>}
            <button
              className="icon-button popup-close"
              title="关闭 (Esc)"
              onClick={() => void window.engram.popup.close()}
            >
              ×
            </button>
          </div>
        </header>

        <div className="popup-input-wrap">
          <textarea
            ref={textareaRef}
            className="popup-textarea"
            value={text}
            onChange={(event) => changeText(event.target.value)}
            placeholder={`选中文字后按 ${menuShortcut}，或直接在这里粘贴…`}
            rows={3}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                event.preventDefault()
                void run(activeAction ?? 'translate-zh')
              }
            }}
          />
          <div className="popup-input-meta">
            <span className={text.length > MAX_INPUT_CHARS ? 'over-limit' : ''}>
              {text.length.toLocaleString()} / {MAX_INPUT_CHARS.toLocaleString()}
            </span>
            <span className="hint">Ctrl + Enter 执行</span>
          </div>
        </div>

        <div className="popup-actions">
          {actions.map((action) => (
            <button
              key={action.id}
              className={`action-button ${activeAction === action.id ? 'active' : ''}`}
              onClick={() => void run(action.id)}
              disabled={!text.trim() || streaming}
              title={`${action.description}${action.shortcut ? ` · ${action.shortcut.replace('Control', 'Ctrl')}` : ''}`}
            >
              <span className="action-label">{action.label}</span>
              <span className="action-desc">{action.description}</span>
            </button>
          ))}
        </div>

        {error && (
          <div className="popup-error">
            <span>{error}</span>
            {(errorCode === 'NO_API_KEY' ||
              errorCode === 'NO_MODEL' ||
              errorCode === 'KEY_UNREADABLE' ||
              errorCode === 'INVALID_API_KEY') && (
              <button className="link-button" onClick={openMain}>
                去设置
              </button>
            )}
          </div>
        )}

        <div className="popup-result">
          {(streaming || result) && (
            <>
              <div className="popup-result-head">
                <span>{activeMeta?.label ?? '结果'}</span>
                {streaming ? (
                  <span className="streaming-label">生成中…</span>
                ) : isCorrection ? (
                  <div className="popup-copy-actions">
                    <button className="btn btn-ghost btn-xs" onClick={() => void copyCorrected()}>
                      {copiedMode === 'corrected'
                        ? '已复制'
                        : activeAction === 'grammar'
                          ? '复制修正结果'
                          : activeAction === 'polite'
                            ? '复制客气版'
                            : '复制润色结果'}
                    </button>
                    <button className="btn btn-ghost btn-xs" onClick={() => void copyAll()}>
                      {copiedMode === 'all' ? '已复制' : '复制结果+说明'}
                    </button>
                  </div>
                ) : (
                  <button className="btn btn-ghost btn-xs" onClick={() => void copyAll()}>
                    {copiedMode === 'all' ? '已复制' : '复制'}
                  </button>
                )}
              </div>
              <div className="popup-result-body">
                {isCorrection ? (
                  <DiffView
                    original={text}
                    result={result}
                    targetTitles={correctionTargetTitles()}
                  />
                ) : (
                  <Markdown>{result}</Markdown>
                )}
                {streaming && <span className="cursor" />}
              </div>
            </>
          )}

          {!streaming && !result && !error && (
            <div className="popup-empty">
              <div className="popup-empty-mark">⌁</div>
              <div>选一个动作开始</div>
              <div className="hint">翻译、语法订正、润色或解释用法</div>
            </div>
          )}
        </div>

        <footer className="popup-footer">
          <span className="hint">
            {runResult?.model
              ? `模型：${runResult.model}${runResult.historyId ? ' · 已记录' : ''}`
              : '只记录语法订正和表达润色'}
          </span>
          <div className="popup-footer-actions">
            {activeAction && !streaming && (
              <button className="btn btn-ghost btn-xs" onClick={() => void run(activeAction)}>
                重试
              </button>
            )}
            <button className="btn btn-ghost btn-xs" onClick={openMain}>
              打开主窗口
            </button>
          </div>
        </footer>
      </div>
    </div>
  )
}
