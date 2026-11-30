import { app, dialog, Menu } from 'electron'
import { existsSync } from 'node:fs'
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
