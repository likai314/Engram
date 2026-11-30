import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const root = process.cwd()
const electronRoot = join(root, 'node_modules', 'electron')
const electronInstall = join(electronRoot, 'install.js')
const electronPathFile = join(electronRoot, 'path.txt')
const electronBinary = join(
  electronRoot,
  'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron'
)

if (!existsSync(electronInstall)) {
  console.error('[setup] Electron is not installed. Run: npm install')
  process.exit(1)
}

if (!existsSync(electronPathFile) || !existsSync(electronBinary)) {
  console.log('[setup] Electron binary missing, downloading...')
  const result = spawnSync(process.execPath, [electronInstall], { stdio: 'inherit' })
  if (result.error) {
    console.error('[setup] Failed to launch the Electron installer:', result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    console.error('[setup] Electron download failed.')
    console.error(
      '[setup] If GitHub is slow, set ELECTRON_MIRROR first, for example:'
    )
    console.error('        $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"')
    process.exit(result.status ?? 1)
  }
}

console.log('[setup] Electron ready.')

const require = createRequire(import.meta.url)
try {
  const hook = require('uiohook-napi')
  if (!hook?.uIOhook || !hook?.UiohookKey) {
    throw new Error('uiohook-napi did not export the expected API')
  }
  console.log('[setup] uiohook-napi ready.')
} catch (error) {
  console.warn('[setup] uiohook-napi failed to load:', error instanceof Error ? error.message : error)
  console.warn('[setup] Selection capture will not work until it is rebuilt:')
  console.warn('        npm rebuild uiohook-napi')
}
