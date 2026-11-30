import { useEffect, useState } from 'react'
import type { AppPage, Bootstrap } from '../../shared/types'
import { HistoryView } from './components/HistoryView'
import { Onboarding } from './components/Onboarding'
import { SettingsView } from './components/SettingsView'
import { errorText, unwrap } from './lib'

function LoadingScreen(): React.JSX.Element {
  return (
    <div className="onboarding">
      <div className="loading-card">
        <div className="brand-mark" aria-hidden="true">✦</div>
        <div className="muted">正在打开 Selection Assistant…</div>
      </div>
    </div>
  )
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }): React.JSX.Element {
  return (
    <div className="onboarding">
      <div className="onboarding-card">
        <h1>启动失败</h1>
        <p className="muted">{message}</p>
        <button className="btn btn-primary" onClick={onRetry}>
          重试
        </button>
      </div>
    </div>
  )
}

function CreateProfileModal({
  onClose,
  onCreate
}: {
  onClose: () => void
  onCreate: (name: string) => Promise<void>
}): React.JSX.Element {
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
      onClose()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(event) => event.stopPropagation()}>
        <h2>新建 Profile</h2>
        <p className="muted small">历史、设置和 API 覆盖会按 Profile 分开。</p>
        <form onSubmit={(event) => void submit(event)} className="stack">
          <label className="field">
            <span>名称</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={40}
              placeholder="例如：阅读、工作"
            />
          </label>
          {error && <div className="form-error">{error}</div>}
          <div className="form-actions">
            <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}>
              {busy ? '创建中…' : '创建'}
            </button>
            <button className="btn btn-ghost" type="button" onClick={onClose}>
              取消
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function MainApp(): React.JSX.Element {
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [page, setPage] = useState<AppPage>('history')
  const [notice, setNotice] = useState<string | null>(null)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [createOpen, setCreateOpen] = useState(false)

  async function load(): Promise<void> {
    setLoading(true)
    setLoadError(null)
    try {
      setBootstrap(unwrap(await window.engram.bootstrap()))
    } catch (error) {
      setLoadError(errorText(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  useEffect(() => {
    const unsubscribeNavigate = window.engram.events.onNavigate((next) => setPage(next))
    const unsubscribeHistory = window.engram.events.onHistoryChanged(() => {
      setHistoryVersion((value) => value + 1)
    })
    return () => {
      unsubscribeNavigate()
      unsubscribeHistory()
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3200)
    return () => clearTimeout(timer)
  }, [notice])

  async function createProfile(name: string): Promise<void> {
    const next = unwrap(await window.engram.profiles.create(name))
    setBootstrap(next)
    setPage('settings')
    setNotice('Profile 创建成功，先配置 API')
  }

  async function switchProfile(profileId: string): Promise<void> {
    try {
      const next = unwrap(await window.engram.profiles.switch(profileId))
      setBootstrap(next)
      setPage('history')
      setNotice('已切换 Profile')
    } catch (error) {
      setNotice(errorText(error))
    }
  }

  async function openDataDir(): Promise<void> {
    try {
      unwrap(await window.engram.data.openDataDir())
    } catch (error) {
      setNotice(errorText(error))
    }
  }

  if (loading) return <LoadingScreen />
  if (loadError) return <ErrorScreen message={loadError} onRetry={() => void load()} />
  if (!bootstrap) return <LoadingScreen />

  if (!bootstrap.activeProfileId) {
    return <Onboarding onCreate={createProfile} />
  }

  const activeProfile = bootstrap.profiles.find((item) => item.id === bootstrap.activeProfileId)
  if (!activeProfile) return <Onboarding onCreate={createProfile} />

  const hasApi =
    bootstrap.global.hasApiKey || Boolean(bootstrap.activeProfileSettings?.hasApiKey)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">✦</div>
          <div>
            <div className="brand-name">Selection Assistant</div>
            <div className="brand-sub">划词助手</div>
          </div>
        </div>

        <div className="profile-control">
          <div className="small muted">当前 Profile</div>
          <div className="profile-row">
            <div className="profile-avatar">{Array.from(activeProfile.name)[0] ?? 'P'}</div>
            <select
              className="select profile-select"
              value={activeProfile.id}
              onChange={(event) => void switchProfile(event.target.value)}
            >
              {bootstrap.profiles.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name}
                </option>
              ))}
            </select>
            <button
              className="icon-button"
              title="新建 Profile"
              onClick={() => setCreateOpen(true)}
            >
              +
            </button>
          </div>
        </div>

        <nav className="nav">
          <button
            className={`nav-button ${page === 'history' ? 'active' : ''}`}
            onClick={() => setPage('history')}
          >
            <span className="nav-icon">▤</span>
            历史
          </button>
          <button
            className={`nav-button ${page === 'settings' ? 'active' : ''}`}
            onClick={() => setPage('settings')}
          >
            <span className="nav-icon">⚙</span>
            设置
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="small muted">本地优先 · v{bootstrap.version}</div>
          <button className="link-button" onClick={() => void openDataDir()}>
            打开数据目录
          </button>
        </div>
      </aside>

      <main className="main-content">
        {!hasApi && page !== 'settings' && (
          <div className="banner banner-warn">
            <span>还没配置 API，动作会失败。</span>
            <button className="btn btn-primary btn-sm" onClick={() => setPage('settings')}>
              去设置
            </button>
          </div>
        )}

        {page === 'history' ? (
          <HistoryView
            profileId={activeProfile.id}
            refreshKey={historyVersion}
            onNotice={setNotice}
          />
        ) : (
          <SettingsView
            bootstrap={bootstrap}
            onBootstrap={setBootstrap}
            onNotice={setNotice}
          />
        )}
      </main>

      {notice && <div className="toast">{notice}</div>}

      {createOpen && (
        <CreateProfileModal
          onClose={() => setCreateOpen(false)}
          onCreate={createProfile}
        />
      )}
    </div>
  )
}
