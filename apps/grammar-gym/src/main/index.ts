import { app, dialog, Menu } from 'electron'
import { getContent, loadContent } from './content'
import { registerIpc } from './ipc'
import { closeStorage, getDb, initStorage } from './storage'
import { destroyTray, setupTray } from './tray'
import {
  createMainWindow,
  getMainWindow,
  setCloseToTray,
  setQuitting,
  showMainWindow
} from './windows'

app.setName('Grammar Gym')
app.setAppUserModelId('com.engram.grammargym')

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
        loadContent()
        getDb().upsertSeedQuestions(getContent().seeds)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        dialog.showErrorBox('Grammar Gym 启动失败', `无法加载本地数据或内容：\n${message}`)
        app.quit()
        return
      }

      registerIpc()
      createMainWindow()
      setCloseToTray(setupTray())

      if (!getMainWindow()) {
        dialog.showErrorBox('Grammar Gym 启动失败', '主窗口创建失败')
        app.quit()
      }
    })
    .catch((error) => {
      console.error('[main] startup failed', error)
      dialog.showErrorBox('Grammar Gym 启动失败', String(error))
      app.quit()
    })

  app.on('activate', () => {
    showMainWindow()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })

  app.on('before-quit', () => {
    setQuitting(true)
    closeStorage()
    destroyTray()
  })
}
