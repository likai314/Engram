import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ExportData } from '../shared/types'
import { EngramDb } from './db'

let db: EngramDb

beforeEach(() => {
  db = new EngramDb(':memory:')
})

afterEach(() => {
  db.close()
})

describe('profiles', () => {
  it('creates, renames and lists profiles', () => {
    const profile = db.createProfile('默认')
    expect(db.listProfiles()).toHaveLength(1)
    expect(profile.name).toBe('默认')

    const renamed = db.renameProfile(profile.id, '阅读')
    expect(renamed.name).toBe('阅读')
    expect(db.getProfile(profile.id)?.name).toBe('阅读')
  })

  it('rejects duplicate names', () => {
    db.createProfile('A')
    expect(() => db.createProfile('a')).toThrow('PROFILE_NAME_EXISTS')
  })

  it('deletes a profile and its history', () => {
    const profile = db.createProfile('A')
    db.addHistory({
      profileId: profile.id,
      actionId: 'grammar',
      sourceText: 'hello',
      resultText: '你好',
      model: 'mock'
    })

    expect(db.deleteProfile(profile.id)).toBe(true)
    expect(db.listProfiles()).toHaveLength(0)
    expect(db.listHistory(profile.id)).toHaveLength(0)
  })
})

describe('history', () => {
  it('isolates history by profile', () => {
    const a = db.createProfile('A')
    const b = db.createProfile('B')

    db.addHistory({
      profileId: a.id,
      actionId: 'grammar',
      sourceText: 'hello',
      resultText: '你好',
      model: 'mock'
    })

    expect(db.listHistory(a.id)).toHaveLength(1)
    expect(db.listHistory(b.id)).toHaveLength(0)
  })

  it('searches, filters and soft deletes', () => {
    const profile = db.createProfile('A')
    const first = db.addHistory({
      profileId: profile.id,
      actionId: 'grammar',
      sourceText: 'hello world',
      resultText: '你好，世界',
      model: 'mock'
    })
    db.addHistory({
      profileId: profile.id,
      actionId: 'polish',
      sourceText: 'This are wrong',
      resultText: 'This is wrong',
      model: 'mock'
    })

    expect(db.listHistory(profile.id, { query: 'hello' })).toHaveLength(1)
    expect(db.listHistory(profile.id, { query: '世界' })).toHaveLength(1)
    expect(db.listHistory(profile.id, { actionId: 'grammar' })).toHaveLength(1)

    expect(db.deleteHistory(profile.id, first.id)).toBe(true)
    expect(db.listHistory(profile.id)).toHaveLength(1)
    expect(db.exportData('all', profile.id, '0.1.0').profiles[0].history).toHaveLength(1)
  })

  it('filters history by action ids for summaries', () => {
    const profile = db.createProfile('A')
    for (const actionId of ['grammar', 'polish', 'translate-zh']) {
      db.addHistory({
        profileId: profile.id,
        actionId,
        sourceText: `${actionId} source`,
        resultText: `${actionId} result`,
        model: 'mock'
      })
    }

    expect(db.listHistory(profile.id, { actionIds: ['grammar'] })).toHaveLength(1)
    expect(db.listHistory(profile.id, { actionIds: ['grammar', 'polish'] })).toHaveLength(2)
  })

  it('keeps legacy translation and explanation history', () => {
    const profile = db.createProfile('A')
    for (const actionId of ['translate-zh', 'explain', 'grammar', 'polish']) {
      db.addHistory({
        profileId: profile.id,
        actionId,
        sourceText: `${actionId} source`,
        resultText: `${actionId} result`,
        model: 'mock'
      })
    }

    const listed = db.listHistory(profile.id)
    expect(listed).toHaveLength(4)
    expect(listed.map((entry) => entry.actionId)).toEqual(
      expect.arrayContaining(['translate-zh', 'explain', 'grammar', 'polish'])
    )

    const exported = db.exportData('all', profile.id, '0.1.0')
    expect(exported.profiles[0].history.map((entry) => entry.actionId)).toEqual([
      'translate-zh',
      'explain',
      'grammar',
      'polish'
    ])
  })
})

describe('export and import', () => {
  it('exports and imports profiles and history with deduplication', () => {
    const profile = db.createProfile('迁移')
    db.addHistory({
      profileId: profile.id,
      actionId: 'grammar',
      sourceText: 'hello',
      resultText: '你好',
      model: 'mock'
    })
    db.addHistory({
      profileId: profile.id,
      actionId: 'polish',
      sourceText: 'This is fine.',
      resultText: 'This is fine.',
      model: 'mock'
    })

    const exported = db.exportData('all', profile.id, '0.1.0')
    expect(exported.profiles).toHaveLength(1)
    expect(exported.profiles[0].history).toHaveLength(2)

    const target = new EngramDb(':memory:')
    try {
      const first = target.importData(exported)
      expect(first.profilesCreated).toBe(1)
      expect(first.historyImported).toBe(2)

      const second = target.importData(exported)
      expect(second.profilesMerged).toBe(1)
      expect(second.historySkipped).toBe(2)
      expect(target.listHistory(profile.id)).toHaveLength(2)
    } finally {
      target.close()
    }
  })

  it('imports legacy translation history', () => {
    const createdAt = new Date().toISOString()
    const data: ExportData = {
      format: 'engram-selection-assistant',
      version: 1,
      exportedAt: createdAt,
      appVersion: '0.1.0',
      profiles: [
        {
          id: 'imported-profile',
          name: '旧数据',
          createdAt,
          history: [
            {
              id: 'imported-translation',
              actionId: 'translate-zh',
              sourceText: 'hello',
              resultText: '你好',
              model: 'mock',
              createdAt
            },
            {
              id: 'imported-grammar',
              actionId: 'grammar',
              sourceText: 'This are wrong',
              resultText: 'This is wrong',
              model: 'mock',
              createdAt
            }
          ]
        }
      ]
    }

    const summary = db.importData(data)
    expect(summary.historyImported).toBe(2)
    expect(summary.historySkipped).toBe(0)

    const entries = db.listHistory('imported-profile')
    expect(entries).toHaveLength(2)
    expect(entries.map((entry) => entry.actionId)).toEqual(
      expect.arrayContaining(['translate-zh', 'grammar'])
    )
  })

  it('renames an imported profile when its name is already taken', () => {
    const profile = db.createProfile('工作')
    db.addHistory({
      profileId: profile.id,
      actionId: 'grammar',
      sourceText: 'hello',
      resultText: '你好',
      model: 'mock'
    })
    const exported = db.exportData('all', profile.id, '0.1.0')

    const target = new EngramDb(':memory:')
    try {
      target.createProfile('工作')
      target.importData(exported)
      const names = target.listProfiles().map((item) => item.name)
      expect(names).toContain('工作')
      expect(names).toContain('工作 (导入)')
    } finally {
      target.close()
    }
  })
})
