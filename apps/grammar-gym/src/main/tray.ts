import { app, Menu, nativeImage, Tray } from 'electron'
import { join } from 'node:path'
import { setQuitting, showMainWindow } from './windows'

let tray: Tray | null = null

export function setupTray(): boolean {
  if (tray) return true

  const source = nativeImage.createFromPath(join(app.getAppPath(), 'resources', 'icon.png'))
  if (source.isEmpty()) {
    console.warn('[tray] icon missing, close-to-tray disabled')
    return false
  }

  tray = new Tray(source.resize({ width: 32, height: 32, quality: 'best' }))
  tray.setToolTip('Grammar Gym 语法健身房')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '打开 Grammar Gym',
        click: () => showMainWindow()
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
  return true
}

export function destroyTray(): void {
  tray?.destroy()
  tray = null
}
