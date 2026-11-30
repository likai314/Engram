import { randomUUID } from 'node:crypto'
import { BrowserWindow, globalShortcut } from 'electron'
import { ACTIONS, DEFAULT_MENU_SHORTCUT } from '../shared/actions'
import { captureSelection } from './capture'
import { getGlobalSettings } from './storage'
import { showPopup } from './windows'

let opening = false

export interface ShortcutRegistrationResult {
  menu: boolean
  failedActions: string[]
}

async function handleHotkey(autoAction: string | null): Promise<void> {
  if (opening) return

  // Our own window is focused, so there is no external selection to capture.
  // Do not replace the current popup with an error; the user can click back
  // into the source application and press the shortcut again.
  if (BrowserWindow.getFocusedWindow()) return

  opening = true

  try {
    const capture = await captureSelection()
    await showPopup({
      id: randomUUID(),
      text: capture.text ?? '',
      autoAction,
      error: capture.error
    })
  } catch (error) {
    console.error('[shortcut] failed to open popup', error)
  } finally {
    opening = false
  }
}

export async function registerGlobalShortcuts(): Promise<ShortcutRegistrationResult> {
  globalShortcut.unregisterAll()

  const settings = await getGlobalSettings()
  const menuShortcut = settings.menuShortcut || DEFAULT_MENU_SHORTCUT
  let menu = false

  try {
    menu = globalShortcut.register(menuShortcut, () => {
      void handleHotkey(null)
    })
  } catch (error) {
    console.warn(`[shortcut] could not register menu shortcut ${menuShortcut}`, error)
  }

  if (!menu) {
    console.warn(`[shortcut] menu shortcut is unavailable: ${menuShortcut}`)
  }

  const failedActions: string[] = []
  for (const action of ACTIONS) {
    if (!action.shortcut) continue

    try {
      const ok = globalShortcut.register(action.shortcut, () => {
        void handleHotkey(action.id)
      })
      if (!ok) {
        failedActions.push(action.id)
        console.warn(`[shortcut] could not register ${action.shortcut} for ${action.id}`)
      }
    } catch (error) {
      failedActions.push(action.id)
      console.warn(`[shortcut] failed to register ${action.shortcut} for ${action.id}`, error)
    }
  }

  return { menu, failedActions }
}

export function unregisterGlobalShortcuts(): void {
  globalShortcut.unregisterAll()
}
