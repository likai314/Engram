import { randomUUID } from 'node:crypto'
import { globalShortcut } from 'electron'
import { ACTIONS, MENU_SHORTCUT } from '../shared/actions'
import { captureSelection } from './capture'
import { showPopup } from './windows'

let opening = false

async function handleHotkey(autoAction: string | null): Promise<void> {
  if (opening) return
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

export function registerGlobalShortcuts(): void {
  globalShortcut.unregisterAll()

  const menuOk = globalShortcut.register(MENU_SHORTCUT, () => {
    void handleHotkey(null)
  })
  if (!menuOk) console.warn(`[shortcut] could not register ${MENU_SHORTCUT}`)

  for (const action of ACTIONS) {
    if (!action.shortcut) continue
    const ok = globalShortcut.register(action.shortcut, () => {
      void handleHotkey(action.id)
    })
    if (!ok) console.warn(`[shortcut] could not register ${action.shortcut} for ${action.id}`)
  }
}

export function unregisterGlobalShortcuts(): void {
  globalShortcut.unregisterAll()
}
