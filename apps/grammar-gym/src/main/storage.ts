import { join } from 'node:path'
import { GrammarDb } from './db'
import { getDataDir, initDataDir } from './paths'

let db: GrammarDb | null = null

export function initStorage(): void {
  initDataDir()
  db = new GrammarDb(join(getDataDir(), 'grammar-gym.db'))
}

export function getDb(): GrammarDb {
  if (!db) throw new Error('STORAGE_NOT_READY')
  return db
}

export function closeStorage(): void {
  db?.close()
  db = null
}
