import { useState } from 'react'
import { DEFAULT_MENU_SHORTCUT } from '../../../shared/actions'
import { errorText } from '../lib'

interface OnboardingProps {
  onCreate: (name: string) => Promise<void>
}

export function Onboarding({ onCreate }: OnboardingProps): React.JSX.Element {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return

    setBusy(true)
    setError(null)
    try {
      await onCreate(name)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <div className="brand brand-large">
          <div className="brand-mark" aria-hidden="true">✦</div>
          <div>
            <div className="brand-name">Selection Assistant</div>
            <div className="brand-sub">划词助手</div>
          </div>
        </div>

        <h1>先建一个本地 Profile</h1>
        <p className="muted">
          数据只存在这台电脑上。Profile 用来分隔历史和设置，不是登录账号，也没有密码。
        </p>

        <form onSubmit={(event) => void submit(event)} className="stack">
          <label className="field">
            <span>Profile 名称</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：默认、工作、阅读"
              maxLength={40}
            />
          </label>

          {error && <div className="form-error">{error}</div>}

          <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
            {busy ? '创建中…' : '创建并开始'}
          </button>
        </form>

        <p className="hint">
          创建后先去设置里填 Base URL、API key 和模型名，然后选中文字按
          <kbd>{DEFAULT_MENU_SHORTCUT}</kbd> 试用。
        </p>
      </div>
    </div>
  )
}
