import { useEffect, useState } from 'react'
import type { Bootstrap } from '../../../shared/types'
import { errorMessage } from '../lib'

interface Props {
  bootstrap: Bootstrap
  onChanged: (next: Bootstrap) => void
  onToast: (message: string, kind?: 'ok' | 'error') => void
  onOpenProfiles: () => void
}

export default function SettingsPage({
  bootstrap,
  onChanged,
  onToast,
  onOpenProfiles
}: Props) {
  const [baseUrl, setBaseUrl] = useState(bootstrap.settings.baseUrl)
  const [model, setModel] = useState(bootstrap.settings.model)
  const [useMock, setUseMock] = useState(bootstrap.settings.useMock)
  const [editMode, setEditMode] = useState(bootstrap.settings.editMode)
  const [dailyGoal, setDailyGoal] = useState(bootstrap.settings.dailyGoal)
  const [apiKey, setApiKey] = useState('')
  const [saving, setSaving] = useState(false)
  const [savingKey, setSavingKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    setBaseUrl(bootstrap.settings.baseUrl)
    setModel(bootstrap.settings.model)
    setUseMock(bootstrap.settings.useMock)
    setEditMode(bootstrap.settings.editMode)
    setDailyGoal(bootstrap.settings.dailyGoal)
  }, [bootstrap.settings])

  const saveGeneral = async (): Promise<void> => {
    if (!useMock && !bootstrap.hasApiKey) {
      onToast('请先保存 API Key，或保持演示模式。', 'error')
      return
    }

    setSaving(true)
    try {
      const next = await window.grammarGym.saveSettings({
        baseUrl,
        model,
        useMock,
        editMode,
        dailyGoal
      })
      onChanged(next)
      onToast('设置已保存。')
    } catch (saveError) {
      onToast(errorMessage(saveError), 'error')
    } finally {
      setSaving(false)
    }
  }

  const saveKey = async (): Promise<void> => {
    if (!apiKey.trim()) {
      onToast('请输入 API Key。', 'error')
      return
    }

    setSavingKey(true)
    try {
      await window.grammarGym.saveSettings({
        baseUrl,
        model,
        useMock,
        editMode,
        dailyGoal
      })
      const next = await window.grammarGym.saveApiKey(apiKey.trim())
      onChanged(next)
      setApiKey('')
      onToast('API Key 已保存到本机，已切换到 DeepSeek 出题；重启后无需重填。')
    } catch (saveError) {
      onToast(errorMessage(saveError), 'error')
    } finally {
      setSavingKey(false)
    }
  }

  const clearKey = async (): Promise<void> => {
    if (!window.confirm('清除本机保存的 API Key？清除后会切回演示模式。')) return

    setSavingKey(true)
    try {
      const next = await window.grammarGym.saveApiKey(null)
      onChanged(next)
      onToast('已清除 API Key，切回演示模式。')
    } catch (clearError) {
      onToast(errorMessage(clearError), 'error')
    } finally {
      setSavingKey(false)
    }
  }

  const testConnection = async (): Promise<void> => {
    setTesting(true)
    try {
      const result = await window.grammarGym.testConnection()
      onToast(`连接成功：${result.model}`)
    } catch (testError) {
      onToast(errorMessage(testError), 'error')
    } finally {
      setTesting(false)
    }
  }

  const exportData = async (): Promise<void> => {
    setExporting(true)
    try {
      const result = await window.grammarGym.exportData()
      if (result) onToast(`已导出到 ${result.path}`)
    } catch (exportError) {
      onToast(errorMessage(exportError), 'error')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">SETTINGS</p>
          <h1 className="page-title">设置</h1>
          <p className="page-subtitle">API Key 只保存在本机，不会进入导出文件。</p>
        </div>
        <button className="primary-button" onClick={() => void saveGeneral()} disabled={saving}>
          {saving ? '保存中…' : '保存设置'}
        </button>
      </header>

      <section className="card card-pad settings-section">
        <div className="section-head tight">
          <div>
            <p className="eyebrow">PROFILE</p>
            <h2>账户</h2>
          </div>
          <button className="secondary-button small" onClick={onOpenProfiles}>
            管理账户
          </button>
        </div>
        <p className="muted">
          当前账户：<strong>{bootstrap.activeProfile.name}</strong>。练习记录、错题、统计和待修正按账户隔离。
        </p>
      </section>

      <section className="card card-pad settings-section">
        <div className="section-head tight">
          <div>
            <p className="eyebrow">MODEL</p>
            <h2>DeepSeek 设置</h2>
          </div>
          <span className={bootstrap.hasApiKey ? 'badge green' : 'badge'}>
            {bootstrap.hasApiKey ? '已保存 Key' : '未配置 Key'}
          </span>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>Base URL</span>
            <input
              className="text-input"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.deepseek.com"
            />
          </label>
          <label className="field">
            <span>模型</span>
            <input
              className="text-input"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="deepseek-flash"
            />
          </label>
        </div>

        <label className="field">
          <span>API Key</span>
          <div className="inline-input-row">
            <input
              className="text-input"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                if (apiKey.trim() && !savingKey) void saveKey()
              }}
              placeholder={bootstrap.hasApiKey ? '已保存，留空不修改' : 'sk-...'}
              autoComplete="off"
            />
            <button
              className="secondary-button"
              onClick={() => void saveKey()}
              disabled={savingKey || !apiKey.trim()}
            >
              {savingKey ? '保存中…' : '保存 Key'}
            </button>
            {bootstrap.hasApiKey && (
              <button className="ghost-button" onClick={() => void clearKey()} disabled={savingKey}>
                清除
              </button>
            )}
          </div>
          {bootstrap.hasApiKey && !apiKey && (
            <p className="muted small">
              API Key 已加密保存在本机，出于安全考虑不会回填到输入框；留空即可继续使用。
            </p>
          )}
        </label>

        <div className="toggle-row">
          <label className="toggle-line">
            <input
              type="checkbox"
              checked={!useMock}
              onChange={(event) => setUseMock(!event.target.checked)}
            />
            <span>
              <strong>使用 DeepSeek 出题</strong>
              <small>关闭时使用内置演示题；保存 Key 后会自动打开。</small>
            </span>
          </label>
          <button
            className="secondary-button small"
            onClick={() => void testConnection()}
            disabled={testing || !bootstrap.hasApiKey}
          >
            {testing ? '测试中…' : '测试已保存的连接'}
          </button>
        </div>

        <p className="muted small">
          默认 DeepSeek 地址是 <code>https://api.deepseek.com</code>，默认模型是{' '}
          <code>deepseek-flash</code>。如果使用其他 OpenAI 兼容服务，也可以改这两项。
        </p>
      </section>

      <section className="card card-pad settings-section">
        <div className="section-head tight">
          <div>
            <p className="eyebrow">LEARNING</p>
            <h2>学习设置</h2>
          </div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>每日目标</span>
            <select
              className="select"
              value={dailyGoal}
              onChange={(event) => setDailyGoal(Number(event.target.value))}
            >
              {[5, 10, 15, 20, 30].map((goal) => (
                <option value={goal} key={goal}>
                  {goal} 题
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="toggle-line">
          <input
            type="checkbox"
            checked={editMode}
            onChange={(event) => setEditMode(event.target.checked)}
          />
          <span>
            <strong>编辑模式</strong>
            <small>
              开启后，左侧会出现“待修正”。学生标记的题可以在这里改题干、选项、答案和解析。
            </small>
          </span>
        </label>

        <div className="panel-note">
          <strong>严格模式固定开启</strong>
          <p>
            AI 生成题目后，会再用一轮独立解题校验答案。答案不一致、结构不合格或题干有歧义的题不会进入练习。
          </p>
        </div>
      </section>

      <section className="card card-pad settings-section">
        <div className="section-head tight">
          <div>
            <p className="eyebrow">DATA</p>
            <h2>本地数据</h2>
          </div>
        </div>

        <p className="muted">数据库位置：</p>
        <code className="path-box">{bootstrap.dataDir}</code>

        <div className="action-row">
          <button className="secondary-button" onClick={() => void exportData()} disabled={exporting}>
            {exporting ? '导出中…' : '导出数据'}
          </button>
          <button
            className="ghost-button"
            onClick={() => {
              void window.grammarGym.openDataDir().catch((openError) => {
                onToast(errorMessage(openError), 'error')
              })
            }}
          >
            打开数据目录
          </button>
        </div>

        <p className="muted small">
          导出内容包括题目、练习记录、作答和标记，不包含 API Key。当前版本暂不支持导入。
        </p>
      </section>

      <section className="card card-pad settings-section about-section">
        <div>
          <p className="eyebrow">ABOUT</p>
          <h2>Grammar Gym</h2>
          <p className="muted">
            版本 {bootstrap.version} · 语法健身房。内容全部随 app 打包，不依赖仓库其他目录。
          </p>
        </div>
        <div className="about-badges">
          <span className="badge">Electron</span>
          <span className="badge">React</span>
          <span className="badge">SQLite</span>
          <span className="badge green">严格校验</span>
        </div>
      </section>
    </div>
  )
}
