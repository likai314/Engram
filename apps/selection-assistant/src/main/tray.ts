import { app, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { setQuitting, showMainWindow } from './windows'

let tray: Tray | null = null

export function setupTray(): void {
  if (tray) return

  const icon = nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'tray.png'))
  if (icon.isEmpty()) {
    console.warn('[tray] icon missing, tray will not be shown')
    return
  }

  tray = new Tray(icon)
  tray.setToolTip('Selection Assistant 划词助手')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '打开 Selection Assistant',
        click: () => showMainWindow()
      },
      {
        label: '设置',
        click: () => showMainWindow('settings')
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          setQuitting(true)
          app.quit()
        }
      }
    ])
  )

  tray.on('click', () => showMainWindow())
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
}
