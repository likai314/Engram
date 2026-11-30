import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

let dataDir = ''

export function initDataDir(): string {
  const override = process.env.GRAMMAR_GYM_DATA_DIR?.trim()
  if (override) {
    dataDir = resolve(override)
    mkdirSync(dataDir, { recursive: true })
    return dataDir
  }

  if (app.isPackaged) {
    dataDir = join(app.getPath('userData'), 'data')
  } else {
    const local = join(app.getAppPath(), 'data')
    try {
      mkdirSync(local, { recursive: true })
      dataDir = local
    } catch {
      dataDir = join(app.getPath('userData'), 'data')
    }
  }

  mkdirSync(dataDir, { recursive: true })
  return dataDir
}

export function getDataDir(): string {
  if (!dataDir) throw new Error('DATA_DIR_NOT_READY')
  return dataDir
}

export function getContentDir(): string {
  const candidates = [
    join(app.getAppPath(), 'content'),
    join(process.cwd(), 'content'),
    join(__dirname, '../../content')
  ]

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }

  throw new Error(`CONTENT_DIR_NOT_FOUND: ${candidates.join(', ')}`)
}
