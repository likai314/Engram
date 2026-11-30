import { app, dialog, Menu } from 'electron'
import { startInputHook, stopInputHook } from './capture'
import { registerIpc } from './ipc'
import { registerGlobalShortcuts, unregisterGlobalShortcuts } from './shortcuts'
import { closeStorage, initStorage } from './storage'
import { destroyTray, setupTray } from './tray'
import { createMainWindow, setQuitting, showMainWindow } from './windows'

app.setName('Engram Selection Assistant')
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
        dialog.showErrorBox('Engram 启动失败', `无法打开本地数据库：\n${message}`)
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

      registerGlobalShortcuts()
    })
    .catch((error) => {
      console.error('[main] startup failed', error)
      dialog.showErrorBox('Engram 启动失败', String(error))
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
