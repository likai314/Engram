import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type {
  ExportData,
  ExportHistoryEntry,
  ExportProfile,
  HistoryEntry,
  ImportSummary,
  Profile
} from '../shared/types'

const SCHEMA_VERSION = 1

interface ProfileRow {
  id: string
  name: string
  created_at: string
  updated_at: string
}

interface HistoryRow {
  id: string
  profile_id: string
  action_id: string
  source_text: string
  result_text: string
  model: string | null
  created_at: string
}

interface SettingRow {
  key: string
  value: string
}

export interface AddHistoryInput {
  profileId: string
  actionId: string
  sourceText: string
  resultText: string
  model: string | null
}

export interface ListHistoryOptions {
  query?: string
  actionId?: string
  actionIds?: string[]
  limit?: number
  offset?: number
}

function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function toHistory(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    profileId: row.profile_id,
    actionId: row.action_id,
    sourceText: row.source_text,
    resultText: row.result_text,
    model: row.model,
    createdAt: row.created_at
  }
}

function likePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

function clampLimit(limit: number | undefined): number {
  if (!Number.isFinite(limit)) return 30
  return Math.min(100, Math.max(1, Math.trunc(limit as number)))
}

function clampOffset(offset: number | undefined): number {
  if (!Number.isFinite(offset)) return 0
  return Math.max(0, Math.trunc(offset as number))
}

export class EngramDb {
  private readonly db: DatabaseSync

  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA journal_mode = WAL;')
    this.db.exec('PRAGMA synchronous = NORMAL;')
    this.db.exec('PRAGMA busy_timeout = 5000;')
    this.db.exec('PRAGMA foreign_keys = ON;')
    this.migrate()
  }

  private migrate(): void {
    const row = this.db.prepare('PRAGMA user_version').get() as
      | { user_version: number }
      | undefined
    const version = row?.user_version ?? 0

    if (version > SCHEMA_VERSION) {
      throw new Error(`DATABASE_VERSION_UNSUPPORTED:${version}`)
    }

    if (version < 1) {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS profiles (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT
        );

        CREATE TABLE IF NOT EXISTS settings (
          scope TEXT NOT NULL,
          key TEXT NOT NULL,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          PRIMARY KEY (scope, key)
        );

        CREATE TABLE IF NOT EXISTS history (
          id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL,
          action_id TEXT NOT NULL,
          source_text TEXT NOT NULL,
          result_text TEXT NOT NULL,
          model TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_history_profile_created
          ON history(profile_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_history_profile_action
          ON history(profile_id, action_id);

        PRAGMA user_version = 1;
      `)
    }
  }

  close(): void {
    this.db.close()
  }

  listProfiles(): Profile[] {
    const rows = this.db
      .prepare(
        `SELECT id, name, created_at, updated_at
         FROM profiles
         WHERE deleted_at IS NULL
         ORDER BY created_at ASC, rowid ASC`
      )
      .all() as unknown as ProfileRow[]
    return rows.map(toProfile)
  }

  getProfile(id: string): Profile | null {
    const row = this.db
      .prepare(
        `SELECT id, name, created_at, updated_at
         FROM profiles
         WHERE id = ? AND deleted_at IS NULL`
      )
      .get(id) as unknown as ProfileRow | undefined
    return row ? toProfile(row) : null
  }

  createProfile(name: string): Profile {
    const cleanName = name.trim()
    if (!cleanName) throw new Error('PROFILE_NAME_EMPTY')
    if (cleanName.length > 40) throw new Error('PROFILE_NAME_TOO_LONG')
    if (this.profileNameExists(cleanName)) throw new Error('PROFILE_NAME_EXISTS')

    const id = randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO profiles (id, name, created_at, updated_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(id, cleanName, now, now)

    return { id, name: cleanName, createdAt: now, updatedAt: now }
  }

  renameProfile(id: string, name: string): Profile {
    const cleanName = name.trim()
    if (!cleanName) throw new Error('PROFILE_NAME_EMPTY')
    if (cleanName.length > 40) throw new Error('PROFILE_NAME_TOO_LONG')
    if (this.profileNameExists(cleanName, id)) throw new Error('PROFILE_NAME_EXISTS')

    const now = new Date().toISOString()
    const result = this.db
      .prepare(
        `UPDATE profiles
         SET name = ?, updated_at = ?
         WHERE id = ? AND deleted_at IS NULL`
      )
      .run(cleanName, now, id)

    if (result.changes === 0) throw new Error('PROFILE_NOT_FOUND')
    const profile = this.getProfile(id)
    if (!profile) throw new Error('PROFILE_NOT_FOUND')
    return profile
  }

  deleteProfile(id: string): boolean {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      this.db.prepare('DELETE FROM settings WHERE scope = ?').run(id)
      const result = this.db.prepare('DELETE FROM profiles WHERE id = ?').run(id)
      this.db.exec('COMMIT')
      return result.changes > 0
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  getSetting(scope: string, key: string): string | null {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE scope = ? AND key = ?')
      .get(scope, key) as unknown as { value: string } | undefined
    return row?.value ?? null
  }

  getSettings(scope: string): Record<string, string> {
    const rows = this.db
      .prepare('SELECT key, value FROM settings WHERE scope = ?')
      .all(scope) as unknown as SettingRow[]
    const result: Record<string, string> = {}
    for (const row of rows) result[row.key] = row.value
    return result
  }

  setSetting(scope: string, key: string, value: string): void {
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO settings (scope, key, value, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(scope, key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      )
      .run(scope, key, value, now)
  }

  deleteSetting(scope: string, key: string): void {
    this.db.prepare('DELETE FROM settings WHERE scope = ? AND key = ?').run(scope, key)
  }

  addHistory(input: AddHistoryInput): HistoryEntry {
    const id = randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO history (
           id, profile_id, action_id, source_text, result_text, model,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.profileId,
        input.actionId,
        input.sourceText,
        input.resultText,
        input.model,
        now,
        now
      )

    return {
      id,
      profileId: input.profileId,
      actionId: input.actionId,
      sourceText: input.sourceText,
      resultText: input.resultText,
      model: input.model,
      createdAt: now
    }
  }

  listHistory(profileId: string, options: ListHistoryOptions = {}): HistoryEntry[] {
    const conditions = ['profile_id = ?', 'deleted_at IS NULL']
    const params: Array<string | number> = [profileId]
    const query = options.query?.trim()

    if (query) {
      conditions.push("(source_text LIKE ? ESCAPE '\\' OR result_text LIKE ? ESCAPE '\\')")
      const pattern = likePattern(query)
      params.push(pattern, pattern)
    }

    if (options.actionId) {
      conditions.push('action_id = ?')
      params.push(options.actionId)
    }

    if (options.actionIds && options.actionIds.length > 0) {
      conditions.push(
        `action_id IN (${options.actionIds.map(() => '?').join(', ')})`
      )
      params.push(...options.actionIds)
    }

    params.push(clampLimit(options.limit), clampOffset(options.offset))

    const rows = this.db
      .prepare(
        `SELECT id, profile_id, action_id, source_text, result_text, model, created_at
         FROM history
         WHERE ${conditions.join(' AND ')}
         ORDER BY created_at DESC, rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params) as unknown as HistoryRow[]

    return rows.map(toHistory)
  }

  getHistory(profileId: string, id: string): HistoryEntry | null {
    const row = this.db
      .prepare(
        `SELECT id, profile_id, action_id, source_text, result_text, model, created_at
         FROM history
         WHERE id = ? AND profile_id = ? AND deleted_at IS NULL`
      )
      .get(id, profileId) as unknown as HistoryRow | undefined
    return row ? toHistory(row) : null
  }

  deleteHistory(profileId: string, id: string): boolean {
    const now = new Date().toISOString()
    const result = this.db
      .prepare(
        `UPDATE history
         SET deleted_at = ?, updated_at = ?
         WHERE id = ? AND profile_id = ? AND deleted_at IS NULL`
      )
      .run(now, now, id, profileId)
    return result.changes > 0
  }

  exportData(
    scope: 'all' | 'current',
    activeProfileId: string | null,
    appVersion: string
  ): ExportData {
    const profiles: Profile[] =
      scope === 'current' && activeProfileId
        ? [this.getProfile(activeProfileId)].filter((profile): profile is Profile => Boolean(profile))
        : this.listProfiles()

    const exportedProfiles: ExportProfile[] = profiles.map((profile) => {
      const rows = this.db
        .prepare(
          `SELECT id, action_id, source_text, result_text, model, created_at
           FROM history
           WHERE profile_id = ? AND deleted_at IS NULL
           ORDER BY created_at ASC, rowid ASC`
        )
        .all(profile.id) as unknown as Array<{
        id: string
        action_id: string
        source_text: string
        result_text: string
        model: string | null
        created_at: string
      }>

      const history: ExportHistoryEntry[] = rows.map((row) => ({
        id: row.id,
        actionId: row.action_id,
        sourceText: row.source_text,
        resultText: row.result_text,
        model: row.model,
        createdAt: row.created_at
      }))

      return {
        id: profile.id,
        name: profile.name,
        createdAt: profile.createdAt,
        history
      }
    })

    return {
      format: 'engram-selection-assistant',
      version: 1,
      exportedAt: new Date().toISOString(),
      appVersion,
      profiles: exportedProfiles
    }
  }

  importData(data: ExportData): ImportSummary {
    const summary: ImportSummary = {
      profilesCreated: 0,
      profilesMerged: 0,
      historyImported: 0,
      historySkipped: 0
    }

    this.db.exec('BEGIN IMMEDIATE')
    try {
      for (const profile of data.profiles) {
        const existing = this.getProfile(profile.id)

        if (existing) {
          summary.profilesMerged += 1
        } else {
          const finalName = this.uniqueProfileName(profile.name)
          const now = new Date().toISOString()
          this.db
            .prepare(
              `INSERT INTO profiles (id, name, created_at, updated_at)
               VALUES (?, ?, ?, ?)`
            )
            .run(profile.id, finalName, profile.createdAt, now)
          summary.profilesCreated += 1
        }

        for (const entry of profile.history) {
          const exists = this.db
            .prepare('SELECT 1 AS found FROM history WHERE id = ?')
            .get(entry.id) as unknown as { found: number } | undefined

          if (exists) {
            summary.historySkipped += 1
            continue
          }

          const now = new Date().toISOString()
          this.db
            .prepare(
              `INSERT INTO history (
                 id, profile_id, action_id, source_text, result_text, model,
                 created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              entry.id,
              profile.id,
              entry.actionId,
              entry.sourceText,
              entry.resultText,
              entry.model,
              entry.createdAt,
              now
            )
          summary.historyImported += 1
        }
      }

      this.db.exec('COMMIT')
      return summary
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private profileNameExists(name: string, exceptId?: string): boolean {
    const row = exceptId
      ? this.db
          .prepare(
            `SELECT 1 AS found FROM profiles
             WHERE lower(name) = lower(?) AND id <> ? AND deleted_at IS NULL`
          )
          .get(name, exceptId)
      : this.db
          .prepare(
            `SELECT 1 AS found FROM profiles
             WHERE lower(name) = lower(?) AND deleted_at IS NULL`
          )
          .get(name)
    return Boolean(row)
  }

  private uniqueProfileName(name: string): string {
    const base = name.trim() || 'Imported'
    if (!this.profileNameExists(base)) return base

    const suffix = ' (导入)'
    const maxBaseLength = Math.max(1, 40 - suffix.length)
    const trimmedBase = base.slice(0, maxBaseLength)
    if (!this.profileNameExists(`${trimmedBase}${suffix}`)) return `${trimmedBase}${suffix}`

    for (let index = 2; index < 1000; index += 1) {
      const candidate = `${trimmedBase} (导入 ${index})`
      if (!this.profileNameExists(candidate)) return candidate.slice(0, 40)
    }

    throw new Error('PROFILE_NAME_IMPORT_CONFLICT')
  }
}
