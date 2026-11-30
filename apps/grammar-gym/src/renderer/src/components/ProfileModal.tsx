import { useEffect, useState } from 'react'
import type { Bootstrap } from '../../../shared/types'
import { cn, errorMessage } from '../lib'

interface Props {
  bootstrap: Bootstrap
  onClose: () => void
  onSwitch: (id: string) => Promise<boolean>
  onCreate: (name: string) => Promise<boolean>
  onRename: (id: string, name: string) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
}

export default function ProfileModal({
  bootstrap,
  onClose,
  onSwitch,
  onCreate,
  onRename,
  onRemove
}: Props) {
  const [newName, setNewName] = useState('')
  const [renameName, setRenameName] = useState(bootstrap.activeProfile.name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setRenameName(bootstrap.activeProfile.name)
  }, [bootstrap.activeProfile.name])

  const run = async (action: () => Promise<boolean>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const changed = await action()
      if (changed) onClose()
    } catch (actionError) {
      setError(errorMessage(actionError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="modal-overlay"
      onMouseDown={() => {
        if (!busy) onClose()
      }}
    >
      <div className="modal profile-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="eyebrow">PROFILES</p>
            <h2>账户</h2>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭" disabled={busy}>
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="muted">
            每个账户的练习记录、错题、统计和待修正彼此隔离。API Key 和模型设置在本机共享。
          </p>

          <div className="profile-list">
            {bootstrap.profiles.map((profile) => {
              const active = profile.id === bootstrap.activeProfileId
              return (
                <button
                  type="button"
                  key={profile.id}
                  className={cn('profile-row', active && 'active')}
                  onClick={() => {
                    if (!active) void run(() => onSwitch(profile.id))
                  }}
                  disabled={busy}
                >
                  <span className="profile-avatar">{profile.name.slice(0, 1).toUpperCase()}</span>
                  <span className="profile-copy">
                    <strong>{profile.name}</strong>
                    <small>{active ? '当前账户' : '点击切换'}</small>
                  </span>
                  {active && <span className="badge green">当前</span>}
                </button>
              )
            })}
          </div>

          <div className="profile-section">
            <h3>新建账户</h3>
            <div className="inline-input-row">
              <input
                className="text-input"
                value={newName}
                maxLength={40}
                onChange={(event) => setNewName(event.target.value)}
                placeholder="例如：小明"
                disabled={busy}
              />
              <button
                className="secondary-button"
                disabled={busy || !newName.trim()}
                onClick={() => {
                  const name = newName.trim()
                  if (!name) return
                  void run(async () => {
                    const changed = await onCreate(name)
                    if (changed) setNewName('')
                    return changed
                  })
                }}
              >
                创建
              </button>
            </div>
          </div>

          <div className="profile-section">
            <h3>重命名当前账户</h3>
            <div className="inline-input-row">
              <input
                className="text-input"
                value={renameName}
                maxLength={40}
                onChange={(event) => setRenameName(event.target.value)}
                disabled={busy}
              />
              <button
                className="secondary-button"
                disabled={busy || !renameName.trim() || renameName.trim() === bootstrap.activeProfile.name}
                onClick={() => {
                  const name = renameName.trim()
                  if (!name) return
                  void run(() => onRename(bootstrap.activeProfileId, name))
                }}
              >
                保存
              </button>
            </div>
          </div>

          {bootstrap.profiles.length > 1 && (
            <div className="profile-danger">
              <button
                className="ghost-button danger"
                disabled={busy}
                onClick={() => void run(() => onRemove(bootstrap.activeProfileId))}
              >
                删除当前账户及其练习数据
              </button>
            </div>
          )}

          {error && <p className="form-error">{error}</p>}
        </div>
      </div>
    </div>
  )
}
