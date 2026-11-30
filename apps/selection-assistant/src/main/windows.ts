import { app, BrowserWindow, screen, shell } from 'electron'
import { join } from 'node:path'
import type { AppPage, PopupOpenPayload } from '../shared/types'

const POPUP_WIDTH = 440
const POPUP_HEIGHT = 560
const isDev = !app.isPackaged

let mainWindow: BrowserWindow | null = null
let popupWindow: BrowserWindow | null = null
let quitting = false
let pendingPopup: PopupOpenPayload | null = null
let pendingPage: AppPage | null = null

export function setQuitting(value: boolean): void {
  quitting = value
}

export function isQuitting(): boolean {
  return quitting
}

function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

function iconPath(): string {
  return join(app.getAppPath(), 'resources', 'tray.png')
}

function loadPage(win: BrowserWindow, page: 'index' | 'popup'): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    const base = devUrl.endsWith('/') ? devUrl : `${devUrl}/`
    void win.loadURL(new URL(`${page}.html`, base).toString())
  } else {
    void win.loadFile(join(__dirname, `../renderer/${page}.html`))
  }
}

export function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow

  mainWindow = new BrowserWindow({
    width: 1060,
    height: 720,
    minWidth: 900,
    minHeight: 580,
    show: false,
    title: 'Engram 划词助手',
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    icon: iconPath(),
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false
    }
  })

  mainWindow.setMenuBarVisibility(false)
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  mainWindow.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    mainWindow?.hide()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.once('did-finish-load', () => {
    if (pendingPage) {
      const page = pendingPage
      pendingPage = null
      mainWindow?.webContents.send('main:navigate', page)
    }
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  loadPage(mainWindow, 'index')
  return mainWindow
}

export function showMainWindow(page?: AppPage): void {
  if (page) pendingPage = page

  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow()
  } else {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    if (page) {
      if (mainWindow.webContents.isLoadingMainFrame()) {
        pendingPage = page
      } else {
        pendingPage = null
        mainWindow.webContents.send('main:navigate', page)
      }
    }
  }
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}

function createPopupWindow(): BrowserWindow {
  popupWindow = new BrowserWindow({
    width: POPUP_WIDTH,
    height: POPUP_HEIGHT,
    show: false,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    title: 'Engram',
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false
    }
  })

  popupWindow.setMenu(null)
  popupWindow.setSkipTaskbar(true)
  popupWindow.setAlwaysOnTop(true, 'floating')
  popupWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  popupWindow.on('blur', () => {
    if (!isDev) popupWindow?.hide()
  })

  popupWindow.on('closed', () => {
    popupWindow = null
  })

  loadPage(popupWindow, 'popup')
  return popupWindow
}

async function ensurePopup(): Promise<BrowserWindow> {
  if (popupWindow && !popupWindow.isDestroyed()) {
    if (popupWindow.webContents.isLoadingMainFrame()) {
      await new Promise<void>((resolve) => {
        popupWindow?.webContents.once('did-finish-load', () => resolve())
      })
    }
    return popupWindow
  }

  const win = createPopupWindow()
  await new Promise<void>((resolve) => {
    win.webContents.once('did-finish-load', () => resolve())
  })
  return win
}

function positionPopup(win: BrowserWindow): void {
  const cursor = screen.getCursorScreenPoint()
  const display = screen.getDisplayNearestPoint(cursor)
  const area = display.workArea

  const x = Math.min(
    Math.max(cursor.x + 12, area.x + 8),
    area.x + area.width - POPUP_WIDTH - 8
  )
  const y = Math.min(
    Math.max(cursor.y + 12, area.y + 8),
    area.y + area.height - POPUP_HEIGHT - 8
  )

  win.setBounds({ x: Math.round(x), y: Math.round(y), width: POPUP_WIDTH, height: POPUP_HEIGHT })
}

export async function showPopup(payload: PopupOpenPayload): Promise<void> {
  pendingPopup = payload
  const win = await ensurePopup()
  positionPopup(win)
  win.show()
  win.focus()
  if (!win.webContents.isDestroyed()) {
    win.webContents.send('popup:open', payload)
  }
}

export function consumePendingPopup(): PopupOpenPayload | null {
  const payload = pendingPopup
  pendingPopup = null
  return payload
}

export function hidePopup(): void {
  popupWindow?.hide()
}

export function isPopupVisible(): boolean {
  return Boolean(popupWindow && !popupWindow.isDestroyed() && popupWindow.isVisible())
}

export function sendToPopup(channel: string, payload: unknown): void {
  if (!popupWindow || popupWindow.isDestroyed()) return
  try {
    popupWindow.webContents.send(channel, payload)
  } catch {
    // The popup can disappear while a model response is streaming.
  }
}

export function sendToMain(channel: string, payload?: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return
  try {
    mainWindow.webContents.send(channel, payload)
  } catch {
    // The main window can be closing while a background request finishes.
  }
}

export function notifyHistoryChanged(): void {
  sendToMain('history:changed')
}
