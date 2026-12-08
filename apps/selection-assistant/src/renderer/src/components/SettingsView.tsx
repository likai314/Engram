import { useEffect, useState } from 'react'
import { DEFAULT_MENU_SHORTCUT } from '../../../shared/actions'
import type { Bootstrap, Profile } from '../../../shared/types'
import { copyText, errorText, unwrap } from '../lib'

interface SettingsViewProps {
  bootstrap: Bootstrap
  onBootstrap: (bootstrap: Bootstrap) => void
  onNotice: (message: string) => void
}

function StatusPill({ ok, label }: { ok: boolean; label: string }): React.JSX.Element {
  return <span className={`pill ${ok ? 'pill-ok' : 'pill-warn'}`}>{label}</span>
}

function SettingsCard({
  title,
  description,
  children
}: {
  title: string
  description?: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="card settings-card">
      <div className="settings-card-header">
        <div>
          <h2>{title}</h2>
          {description && <p className="muted small">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  )
}

function GlobalApiCard({
  bootstrap,
  onBootstrap,
  onNotice
}: SettingsViewProps): React.JSX.Element {  const [baseUrl, setBaseUrl] = useState(bootstrap.global.apiBaseUrl)
  const [model, setModel] = useState(bootstrap.global.apiModel)
  const [keyInput, setKeyInput] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setBaseUrl(bootstrap.global.apiBaseUrl)
    setModel(bootstrap.global.apiModel)
    setKeyInput('')
  }, [bootstrap.global.apiBaseUrl, bootstrap.global.apiModel, bootstrap.global.hasApiKey])

  async function save(): Promise<void> {
    if (saving) return
    setSaving(true)
    try {
      let next = unwrap(
        await window.engram.settings.updateGlobal({ apiBaseUrl: baseUrl, apiModel: model })
      )
      onBootstrap(next)

      if (keyInput.trim()) {
        next = unwrap(await window.engram.settings.setApiKey('global', keyInput.trim()))
        onBootstrap(next)
        setKeyInput('')
      }
      onNotice('全局 API 配置已保存')
    } catch (error) {
      onNotice(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  async function clearKey(): Promise<void> {
    try {
      const next = unwrap(await window.engram.settings.setApiKey('global', null))
      onBootstrap(next)
      onNotice('已清除全局 API key')
    } catch (error) {
      onNotice(errorText(error))
    }
  }

  return (
    <SettingsCard
      title="全局 API"
      description="默认使用 DeepSeek；也兼容其他 OpenAI 兼容的 /chat/completions 接口。"
    >
      <div className="form-grid">
        <label className="field">
          <span>Base URL</span>
          <input
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://api.deepseek.com"
            spellCheck={false}
          />
        </label>

        <label className="field">
          <span>模型</span>
          <input
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="deepseek-flash"
            spellCheck={false}
          />
        </label>
      </div>

      <label className="field">
        <span>
          API Key
          <StatusPill
            ok={bootstrap.global.hasApiKey && !bootstrap.global.apiKeyUnreadable}
            label={
              bootstrap.global.apiKeyUnreadable
                ? '无法解密'
                : bootstrap.global.hasApiKey
                  ? '已配置'
                  : '未配置'
            }
          />
        </span>
        <input
          type="password"
          value={keyInput}
          onChange={(event) => setKeyInput(event.target.value)}
          placeholder="留空表示不修改；输入新 key 后保存"
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      {bootstrap.global.apiKeyUnreadable && (
        <div className="form-error">
          当前 key 无法解密，可能来自另一台电脑。请输入新的 key 覆盖。
        </div>
      )}

      <div className="form-actions">
        <button className="btn btn-primary" onClick={() => void save()} disabled={saving}>
          {saving ? '保存中…' : '保存全局配置'}
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => {
            setBaseUrl('https://api.deepseek.com')
            setModel('deepseek-flash')
          }}
        >
          填入 DeepSeek 默认值
        </button>
        {bootstrap.global.hasApiKey && (
          <button className="btn btn-ghost" onClick={() => void clearKey()}>
            清除 key
          </button>
        )}
        <span className="hint">
          key 只保存在本机，不会下发到界面进程，也不会导出。
        </span>
      </div>
    </SettingsCard>
  )
}

function acceleratorFromEvent(event: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return null

  let key: string
  if (event.key === ' ' || event.key === 'Space') key = 'Space'
  else if (/^[a-z]$/i.test(event.key)) key = event.key.toUpperCase()
  else if (/^[0-9]$/.test(event.key)) key = event.key
  else if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(event.key)) key = event.key.toUpperCase()
  else return null

  const modifiers: string[] = []
  if (event.ctrlKey) modifiers.push('Control')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')
  if (event.metaKey) modifiers.push('Super')

  if (modifiers.length === 0 && !/^F\d+$/.test(key)) return null

  const accelerator = [...modifiers, key].join('+')
  if (accelerator === 'Alt+F4' || accelerator === 'Alt+Space') return null
  return accelerator
}

function ShortcutCard({
  bootstrap,
  onBootstrap,
  onNotice
}: SettingsViewProps): React.JSX.Element {
  const [recording, setRecording] = useState(false)
  const [shortcut, setShortcut] = useState(bootstrap.global.menuShortcut)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setShortcut(bootstrap.global.menuShortcut)
  }, [bootstrap.global.menuShortcut])

  useEffect(() => {
    if (!recording) return
    void window.engram.shortcuts.pause()
    return () => {
      void window.engram.shortcuts.resume()
    }
  }, [recording])

  useEffect(() => {
    if (!recording) return

    function onKeyDown(event: KeyboardEvent): void {
      event.preventDefault()
      event.stopPropagation()

      if (event.key === 'Escape') {
        setRecording(false)
        return
      }

      const accelerator = acceleratorFromEvent(event)
      if (accelerator) {
        setShortcut(accelerator)
        setRecording(false)
      }
    }

    function onBlur(): void {
      setRecording(false)
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onBlur)
    }
  }, [recording])

  async function save(): Promise<void> {
    if (saving || recording) return
    setSaving(true)
    try {
      const next = unwrap(
        await window.engram.settings.updateGlobal({ menuShortcut: shortcut })
      )
      onBootstrap(next)
      onNotice('快捷键已更新')
    } catch (error) {
      onNotice(errorText(error))
      try {
        onBootstrap(unwrap(await window.engram.bootstrap()))
      } catch {
        // Keep the current view if the refresh also fails.
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <SettingsCard
      title="快捷键"
      description="呼出划词窗口的组合键。录制时全局快捷键会暂时停用，避免误触。"
    >
      <div className="shortcut-row">
        <div className={`shortcut-value ${recording ? 'recording' : ''}`}>
          {recording ? (
            <span>按下组合键…（Esc 取消）</span>
          ) : (
            shortcut
              .split('+')
              .map((part, index) => <kbd key={`${part}-${index}`}>{part}</kbd>)
          )}
        </div>
        <button className="btn btn-ghost" onClick={() => setRecording((value) => !value)}>
          {recording ? '取消录制' : '录制'}
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => setShortcut(DEFAULT_MENU_SHORTCUT)}
          disabled={recording}
        >
          恢复默认
        </button>
        <button
          className="btn btn-primary"
          onClick={() => void save()}
          disabled={saving || recording}
        >
          {saving ? '保存中…' : '保存快捷键'}
        </button>
      </div>
      <p className="hint">
        默认 {DEFAULT_MENU_SHORTCUT}；需要 Ctrl/Alt/Shift 组合或 F1–F24。动作键仍为
        Ctrl+Alt+1–6。
      </p>
    </SettingsCard>
  )
}

function ProfileCard({
  bootstrap,
  onBootstrap,
  onNotice
}: SettingsViewProps): React.JSX.Element | null {
  const profile = bootstrap.profiles.find((item) => item.id === bootstrap.activeProfileId)
  const settings = bootstrap.activeProfileSettings
  if (!profile || !settings) return null

  return (
    <ProfileCardInner
      key={profile.id}
      profile={profile}
      bootstrap={bootstrap}
      onBootstrap={onBootstrap}
      onNotice={onNotice}
    />
  )
}

function ProfileCardInner({
  profile,
  bootstrap,
  onBootstrap,
  onNotice
}: SettingsViewProps & { profile: Profile }): React.JSX.Element {
  const settings = bootstrap.activeProfileSettings!

  const [useGlobal, setUseGlobal] = useState(settings.useGlobalApi)
  const [baseUrl, setBaseUrl] = useState(settings.apiBaseUrl ?? '')
  const [model, setModel] = useState(settings.apiModel ?? '')
  const [keyInput, setKeyInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [renameValue, setRenameValue] = useState(profile.name)

  useEffect(() => {
    setUseGlobal(settings.useGlobalApi)
    setBaseUrl(settings.apiBaseUrl ?? '')
    setModel(settings.apiModel ?? '')
    setKeyInput('')
  }, [profile.id, settings.useGlobalApi, settings.apiBaseUrl, settings.apiModel, settings.hasApiKey])

  useEffect(() => {
    setRenameValue(profile.name)
  }, [profile.id, profile.name])

  async function saveApi(): Promise<void> {
    if (saving) return
    setSaving(true)
    try {
      let next = unwrap(
        await window.engram.settings.updateProfile(profile.id, {
          useGlobalApi: useGlobal,
          apiBaseUrl: useGlobal ? null : baseUrl || null,
          apiModel: useGlobal ? null : model || null
        })
      )
      onBootstrap(next)

      if (!useGlobal && keyInput.trim()) {
        next = unwrap(await window.engram.settings.setApiKey(profile.id, keyInput.trim()))
        onBootstrap(next)
        setKeyInput('')
      }
      onNotice('Profile API 配置已保存')
    } catch (error) {
      onNotice(errorText(error))
    } finally {
      setSaving(false)
    }
  }

  async function clearKey(): Promise<void> {
    try {
      const next = unwrap(await window.engram.settings.setApiKey(profile.id, null))
      onBootstrap(next)
      onNotice('已清除 Profile API key')
    } catch (error) {
      onNotice(errorText(error))
    }
  }

  async function rename(): Promise<void> {
    try {
      const next = unwrap(await window.engram.profiles.rename(profile.id, renameValue))
      onBootstrap(next)
      onNotice('Profile 已重命名')
    } catch (error) {
      onNotice(errorText(error))
    }
  }

  async function remove(): Promise<void> {
    if (!window.confirm(`删除 Profile「${profile.name}」？它的历史也会一起删除，且不可撤销。`)) {
      return
    }
    try {
      const next = unwrap(await window.engram.profiles.remove(profile.id))
      onBootstrap(next)
      onNotice('Profile 已删除')
    } catch (error) {
      onNotice(errorText(error))
    }
  }

  const effectiveOk = useGlobal
    ? bootstrap.global.hasApiKey && !bootstrap.global.apiKeyUnreadable
    : settings.hasApiKey && !settings.apiKeyUnreadable

  return (
    <SettingsCard
      title="当前 Profile"
      description="Profile 用来分隔历史、设置和 API 覆盖，不是安全边界。"
    >
      <div className="form-grid">
        <label className="field">
          <span>名称</span>
          <div className="inline-field">
            <input
              value={renameValue}
              onChange={(event) => setRenameValue(event.target.value)}
              maxLength={40}
            />
            <button className="btn btn-ghost" onClick={() => void rename()}>
              重命名
            </button>
          </div>
        </label>

        <div className="field">
          <span>数据</span>
          <div className="inline-field">
            <button className="btn btn-danger" onClick={() => void remove()}>
              删除 Profile
            </button>
            <span className="hint">历史会一起删除</span>
          </div>
        </div>
      </div>

      <div className="divider" />

      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={useGlobal}
          onChange={(event) => setUseGlobal(event.target.checked)}
        />
        <span>使用全局 API 配置</span>
        <StatusPill ok={effectiveOk} label={effectiveOk ? '可用' : '未配置'} />
      </label>

      {!useGlobal && (
        <>
          <div className="form-grid">
            <label className="field">
              <span>Base URL</span>
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="留空继承全局"
                spellCheck={false}
              />
            </label>
            <label className="field">
              <span>模型</span>
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="留空继承全局"
                spellCheck={false}
              />
            </label>
          </div>

          <label className="field">
            <span>
              API Key
              <StatusPill
                ok={settings.hasOwnApiKey && !settings.apiKeyUnreadable}
                label={
                  settings.apiKeyUnreadable
                    ? '无法解密'
                    : settings.hasOwnApiKey
                      ? '已配置'
                      : '继承全局'
                }
              />
            </span>
            <input
              type="password"
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder="留空继承全局；输入新 key 后保存"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          {settings.apiKeyUnreadable && (
            <div className="form-error">
              当前 Profile 的 key 无法解密，请重新输入，或切回全局配置。
            </div>
          )}

          <div className="form-actions">
            {settings.hasOwnApiKey && (
              <button className="btn btn-ghost" onClick={() => void clearKey()}>
                清除 Profile key
              </button>
            )}
          </div>
        </>
      )}

      <div className="form-actions">
        <button className="btn btn-primary" onClick={() => void saveApi()} disabled={saving}>
          {saving ? '保存中…' : '保存 Profile 配置'}
        </button>
      </div>
    </SettingsCard>
  )
}

function DataCard({ bootstrap, onBootstrap, onNotice }: SettingsViewProps): React.JSX.Element {
  const [busy, setBusy] = useState<'all' | 'current' | 'import' | 'dir' | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  async function exportData(scope: 'all' | 'current'): Promise<void> {
    setBusy(scope)
    setMessage(null)
    try {
      const result = unwrap(await window.engram.data.export(scope))
      if (result.path) {
        setMessage(`已导出 ${result.profiles} 个 Profile、${result.entries} 条历史：${result.path}`)
        onNotice('导出完成')
      }
    } catch (error) {
      setMessage(errorText(error))
    } finally {
      setBusy(null)
    }
  }

  async function importData(): Promise<void> {
    setBusy('import')
    setMessage(null)
    try {
      const result = unwrap(await window.engram.data.import())
      if (!result.path) return

      const s = result.summary
      setMessage(
        `导入完成：新增 ${s.profilesCreated} 个 Profile，合并 ${s.profilesMerged} 个；` +
          `导入 ${s.historyImported} 条历史，跳过 ${s.historySkipped} 条重复。`
      )
      const next = unwrap(await window.engram.bootstrap())
      onBootstrap(next)
      onNotice('导入完成')
    } catch (error) {
      setMessage(errorText(error))
    } finally {
      setBusy(null)
    }
  }

  async function openDir(): Promise<void> {
    setBusy('dir')
    try {
      unwrap(await window.engram.data.openDataDir())
    } catch (error) {
      setMessage(errorText(error))
    } finally {
      setBusy(null)
    }
  }

  return (
    <SettingsCard
      title="数据"
      description="换设备时导出 JSON，再到另一台导入。导出不包含 API key。"
    >
      <div className="data-actions">
        <button
          className="btn btn-ghost"
          onClick={() => void exportData('all')}
          disabled={busy !== null}
        >
          导出全部 Profile
        </button>
        <button
          className="btn btn-ghost"
          onClick={() => void exportData('current')}
          disabled={busy !== null || !bootstrap.activeProfileId}
        >
          导出当前 Profile
        </button>
        <button className="btn btn-ghost" onClick={() => void importData()} disabled={busy !== null}>
          导入 JSON
        </button>
        <button className="btn btn-ghost" onClick={() => void openDir()} disabled={busy !== null}>
          打开数据目录
        </button>
      </div>

      <p className="hint">
        源码运行时，数据默认在 app 目录的 <code>data/</code> 下；整个文件夹拷走也可以。API key
        受 Windows 用户绑定，换机器后需要重填。
      </p>

      {message && <div className="data-message">{message}</div>}
    </SettingsCard>
  )
}

function AboutCard({ bootstrap }: { bootstrap: Bootstrap }): React.JSX.Element {
  async function copyDir(): Promise<void> {
    await copyText(bootstrap.dataDir)
  }

  return (
    <SettingsCard title="关于">
      <div className="about-grid">
        <div>
          <span className="muted small">版本</span>
          <div>{bootstrap.version}</div>
        </div>
        <div>
          <span className="muted small">平台</span>
          <div>{bootstrap.platform}</div>
        </div>
        <div className="about-wide">
          <span className="muted small">数据目录</span>
          <div className="inline-field">
            <code className="path">{bootstrap.dataDir}</code>
            <button className="btn btn-ghost btn-sm" onClick={() => void copyDir()}>
              复制
            </button>
          </div>
        </div>
      </div>
      <p className="hint">
        选中文本只会发送到你配置的 OpenAI 兼容接口；历史保存在本机，不做遥测。
      </p>
    </SettingsCard>
  )
}

export function SettingsView({
  bootstrap,
  onBootstrap,
  onNotice
}: SettingsViewProps): React.JSX.Element {
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>设置</h1>
          <p className="muted">全局默认配置、Profile 覆盖、数据迁移。</p>
        </div>
      </header>

      <div className="settings-stack">
        <GlobalApiCard bootstrap={bootstrap} onBootstrap={onBootstrap} onNotice={onNotice} />
        <ShortcutCard bootstrap={bootstrap} onBootstrap={onBootstrap} onNotice={onNotice} />
        <ProfileCard bootstrap={bootstrap} onBootstrap={onBootstrap} onNotice={onNotice} />
        <DataCard bootstrap={bootstrap} onBootstrap={onBootstrap} onNotice={onNotice} />
        <AboutCard bootstrap={bootstrap} />
      </div>
    </div>
  )
}
