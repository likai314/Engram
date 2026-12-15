import { app, dialog, Menu } from 'electron'
import { existsSync, mkdirSync, truncateSync } from 'node:fs'
import { join } from 'node:path'
import { startInputHook, stopInputHook } from './capture'
import { registerIpc } from './ipc'
import { registerGlobalShortcuts, unregisterGlobalShortcuts } from './shortcuts'
import { closeStorage, initStorage } from './storage'
import { destroyTray, setupTray } from './tray'
import { createMainWindow, setQuitting, showMainWindow } from './windows'

app.setName('Selection Assistant')

// safeStorage keeps its encryption key in the userData directory. Reuse the
// pre-rebrand directory when it exists so saved API keys stay decryptable.
const legacyUserData = join(app.getPath('appData'), 'Engram Selection Assistant')
if (existsSync(join(legacyUserData, 'Local State'))) {
  app.setPath('userData', legacyUserData)
}

// Chromium's network service logs "DNS config watch failed" at ERROR level on
// Windows when a system DNS change cannot be watched. It is a harmless warning,
// but Chromium always mirrors ERROR-level native logs to stderr even when
// logging to a file, so it still looks like an app failure in a terminal. Raise
// Chromium's threshold to FATAL and keep fatal messages in a file; the app's
// own console output still goes to the terminal. Set
// SELECTION_ASSISTANT_CHROMIUM_LOG=stderr to restore verbose Chromium logs.
function setupChromiumLogging(): void {
  if (process.env.SELECTION_ASSISTANT_CHROMIUM_LOG === 'stderr') return

  const logDir = join(app.getPath('userData'), 'logs')
  const logFile = join(logDir, 'chromium.log')
  try {
    mkdirSync(logDir, { recursive: true })
    if (existsSync(logFile)) truncateSync(logFile, 0)
    app.commandLine.appendSwitch('enable-logging', 'file')
    app.commandLine.appendSwitch('log-file', logFile)
    app.commandLine.appendSwitch('log-level', '3')
  } catch {
    // Fall back to Chromium's default logging if the file cannot be prepared.
  }
}

app.setAppUserModelId('com.engram.selectionassistant')

process.on('uncaughtException', (error) => {
  console.error('[main] uncaught exception', error)
})
process.on('unhandledRejection', (reason) => {
  console.error('[main] unhandled rejection', reason)
})

const gotLock = app.requestSingleInstanceLock()

if (!gotLock) {
  app.quit()
} else {
  setupChromiumLogging()

  app.on('second-instance', () => {
    showMainWindow()
  })

  app
    .whenReady()
    .then(() => {
      Menu.setApplicationMenu(null)

      try {
        initStorage()
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        dialog.showErrorBox('Selection Assistant 启动失败', `无法打开本地数据库：\n${message}`)
        app.quit()
        return
      }

      registerIpc()
      createMainWindow()
      setupTray()

      try {
        startInputHook()
      } catch (error) {
        console.error('[main] global input hook failed', error)
      }

      void registerGlobalShortcuts()
        .then(({ menu, failedActions }) => {
          if (!menu) console.warn('[main] the menu shortcut is not active')
          if (failedActions.length > 0) {
            console.warn('[main] some action shortcuts are not active', failedActions)
          }
        })
        .catch((error) => {
          console.error('[main] shortcut registration failed', error)
        })
    })
    .catch((error) => {
      console.error('[main] startup failed', error)
      dialog.showErrorBox('Selection Assistant 启动失败', String(error))
      app.quit()
    })

  app.on('activate', () => {
    showMainWindow()
  })

  app.on('window-all-closed', () => {
    // The app lives in the tray so the global hotkey keeps working.
  })

  app.on('before-quit', () => {
    setQuitting(true)
    unregisterGlobalShortcuts()
    stopInputHook()
    closeStorage()
    destroyTray()
  })
}
