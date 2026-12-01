import { app, BrowserWindow, screen, shell } from 'electron'
import { join } from 'node:path'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import type { AppPage, PopupOpenPayload } from '../shared/types'

const POPUP_WIDTH = 440
const DEFAULT_POPUP_HEIGHT = 360
const MIN_POPUP_WIDTH = 360
const MIN_POPUP_HEIGHT = 240
const MAX_POPUP_HEIGHT = 560

let mainWindow: BrowserWindow | null = null
let popupWindow: BrowserWindow | null = null
let dismissHookInstalled = false
let quitting = false
let pendingPopup: PopupOpenPayload | null = null
let pendingPage: AppPage | null = null
let popupUserResized = false
let popupPinned = false
let popupTopmostTimer: NodeJS.Timeout | null = null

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
  return join(app.getAppPath(), 'resources', 'icon.png')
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
    title: 'Selection Assistant 划词助手',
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
    height: DEFAULT_POPUP_HEIGHT,
    show: false,
    frame: false,
    resizable: true,
    minWidth: MIN_POPUP_WIDTH,
    minHeight: MIN_POPUP_HEIGHT,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: false,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: true,
    title: 'Selection Assistant',
    icon: iconPath(),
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
  popupWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  popupWindow.on('focus', () => {
    applyPopupTopmost(true)
  })

  popupWindow.on('blur', () => {
    // Losing focus to another window while the pointer is outside means the
    // user clicked that window; release the temporary topmost level.
    if (popupPinned && !isCursorInsidePopup()) applyPopupTopmost(false)
  })

  popupWindow.on('will-resize', () => {
    popupUserResized = true
  })

  popupWindow.on('closed', () => {
    stopPopupTopmostWatchdog()
    popupPinned = false
    popupWindow = null
  })

  installPopupDismissHook()
  loadPage(popupWindow, 'popup')
  return popupWindow
}

function applyPopupTopmost(pinned: boolean): void {
  const win = popupWindow
  if (!win || win.isDestroyed()) return

  popupPinned = pinned
  if (pinned) {
    win.setAlwaysOnTop(true, 'screen-saver', 1)
    win.moveTop()
    startPopupTopmostWatchdog()
  } else {
    stopPopupTopmostWatchdog()
    win.setAlwaysOnTop(false)
  }
}

function isCursorInsidePopup(): boolean {
  const win = popupWindow
  if (!win || win.isDestroyed()) return false

  const bounds = win.getBounds()
  const point = screen.getCursorScreenPoint()
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  )
}

function startPopupTopmostWatchdog(): void {
  if (popupTopmostTimer) return

  // Some fullscreen apps repaint over a windowed overlay and reclaim the
  // top of the z-order. Reassert the level while the popup is pinned.
  popupTopmostTimer = setInterval(() => {
    if (!popupPinned || !isPopupVisible()) return
    const win = popupWindow
    if (!win || win.isDestroyed()) return
    win.setAlwaysOnTop(true, 'screen-saver', 1)
    win.moveTop()
  }, 250)
}

function stopPopupTopmostWatchdog(): void {
  if (!popupTopmostTimer) return
  clearInterval(popupTopmostTimer)
  popupTopmostTimer = null
}

function installPopupDismissHook(): void {
  if (dismissHookInstalled) return
  dismissHookInstalled = true

  let pointerDownSeen = false

  function releaseIfOutside(): void {
    if (!isPopupVisible() || !popupPinned) return
    if (!isCursorInsidePopup()) applyPopupTopmost(false)
  }

  uIOhook.on('mousedown', () => {
    pointerDownSeen = true
    releaseIfOutside()
  })

  uIOhook.on('mouseup', () => {
    // Fallback for environments where the mouse-down hook is not delivered.
    if (!pointerDownSeen) releaseIfOutside()
    pointerDownSeen = false
  })

  uIOhook.on('keydown', (event) => {
    if (event.keycode === UiohookKey.Escape && isPopupVisible()) hidePopup()
  })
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
  const margin = 16
  const width = Math.min(POPUP_WIDTH, area.width - margin * 2)
  const height = Math.min(DEFAULT_POPUP_HEIGHT, area.height - margin * 2)

  // Default to the bottom-right corner of the active display so the popup
  // stays out of the reading area. Once the user drags it, updates keep
  // the window where it is.
  const x = area.x + area.width - width - margin
  const y = area.y + area.height - height - margin

  popupUserResized = false
  win.setBounds({ x: Math.round(x), y: Math.round(y), width, height })
}

export function resizePopup(requestedHeight: number): void {
  if (!popupWindow || popupWindow.isDestroyed()) return

  const bounds = popupWindow.getBounds()
  const display = screen.getDisplayMatching(bounds)
  const area = display.workArea
  const maxWidth = Math.max(MIN_POPUP_WIDTH, area.width - 16)
  const width = Math.min(Math.max(MIN_POPUP_WIDTH, bounds.width), maxWidth)
  const height = Math.min(
    MAX_POPUP_HEIGHT,
    Math.max(MIN_POPUP_HEIGHT, Math.ceil(requestedHeight)),
    area.height - 16
  )

  // A manual resize may make the window taller, but content that grows
  // afterwards must still fit; never shrink a manually sized window.
  if (popupUserResized && height <= bounds.height) return

  let x = bounds.x
  let y = bounds.y

  if (x + width > area.x + area.width - 8) x = area.x + area.width - width - 8
  if (x < area.x + 8) x = area.x + 8
  if (y + height > area.y + area.height - 8) y = area.y + area.height - height - 8
  if (y < area.y + 8) y = area.y + 8

  popupWindow.setBounds({ x, y, width, height })
}

export async function showPopup(payload: PopupOpenPayload): Promise<void> {
  pendingPopup = payload
  const win = await ensurePopup()
  const wasVisible = win.isVisible()
  if (!wasVisible) positionPopup(win)
  win.setSkipTaskbar(false)
  win.showInactive()
  applyPopupTopmost(true)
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
  stopPopupTopmostWatchdog()
  popupPinned = false
  popupWindow?.hide()
  popupWindow?.setSkipTaskbar(true)
  popupWindow?.setAlwaysOnTop(false)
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
