import { BrowserWindow, ClipboardItem, clipboard } from 'electron'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import type { CaptureResult } from '../shared/types'

const SENTINEL_PREFIX = '__engram_clipboard_'
const MODIFIER_KEYS = new Set<number>([
  UiohookKey.Ctrl,
  UiohookKey.CtrlRight,
  UiohookKey.Alt,
  UiohookKey.AltRight,
  UiohookKey.Shift,
  UiohookKey.ShiftRight,
  UiohookKey.Meta,
  UiohookKey.MetaRight
])

let hookStarted = false
let capturing = false
const pressedKeys = new Set<number>()

interface ClipboardSnapshot {
  items: Electron.ClipboardItem[]
  text: string
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function startInputHook(): void {
  if (hookStarted) return

  uIOhook.on('keydown', (event) => {
    pressedKeys.add(event.keycode)
  })
  uIOhook.on('keyup', (event) => {
    pressedKeys.delete(event.keycode)
  })

  uIOhook.start()
  hookStarted = true
}

export function stopInputHook(): void {
  if (!hookStarted) return
  try {
    uIOhook.stop()
  } finally {
    hookStarted = false
    pressedKeys.clear()
  }
}

async function waitForModifierRelease(timeoutMs = 800): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const stillPressed = [...pressedKeys].some((keycode) => MODIFIER_KEYS.has(keycode))
    if (!stillPressed) return
    await sleep(15)
  }
}

async function snapshotClipboard(): Promise<ClipboardSnapshot> {
  const items: Electron.ClipboardItem[] = []
  let text = ''

  try {
    for (const item of await clipboard.read()) {
      const data: Record<string, Blob | Electron.ClipboardBookmark> = {}
      for (const type of item.types) {
        try {
          data[type] = await item.getType(type)
        } catch (error) {
          console.warn(`[capture] skipped clipboard format ${type}`, error)
        }
      }

      // An empty clipboard, or one that only holds formats Electron cannot
      // expose, can yield an item without usable MIME types. Constructing a
      // ClipboardItem from that throws, so skip it.
      if (Object.keys(data).length === 0) continue

      try {
        items.push(new ClipboardItem(data))
      } catch (error) {
        console.warn('[capture] skipped unreadable clipboard item', error)
      }
    }
  } catch (error) {
    console.warn('[capture] failed to read clipboard snapshot', error)
  }

  try {
    text = await clipboard.readText()
  } catch {
    // Ignore: the clipboard may be locked by another process.
  }

  return { items, text }
}

async function restoreClipboard(snapshot: ClipboardSnapshot): Promise<void> {
  if (snapshot.items.length > 0) {
    try {
      await clipboard.write(snapshot.items)
      return
    } catch (error) {
      console.warn('[capture] failed to restore rich clipboard content', error)
    }
  }

  try {
    if (snapshot.text) {
      await clipboard.writeText(snapshot.text)
    } else {
      clipboard.clear()
    }
  } catch {
    // Ignore: the clipboard may be locked by another process.
  }
}

async function copyAttempt(sentinel: string, keycode: number): Promise<string | null> {
  await clipboard.writeText(sentinel)
  uIOhook.keyTap(keycode, [UiohookKey.Ctrl])
  return waitForCopiedText(sentinel, 900)
}

async function waitForCopiedText(sentinel: string, timeoutMs: number): Promise<string | null> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await sleep(15)
    const text = await clipboard.readText()
    if (text && text !== sentinel) return text
  }
  return null
}

export async function captureSelection(): Promise<CaptureResult> {
  if (capturing) {
    return { text: null, error: '正在读取上一次选中文字，请稍候。' }
  }

  const focused = BrowserWindow.getFocusedWindow()
  if (focused) {
    return { text: null, error: '请先切回目标应用，选中文字后再按快捷键。' }
  }

  capturing = true
  const sentinel = `${SENTINEL_PREFIX}${Date.now()}_${Math.random().toString(36).slice(2)}__`
  let snapshot: ClipboardSnapshot = { items: [], text: '' }

  try {
    snapshot = await snapshotClipboard()
    await waitForModifierRelease()
    await sleep(50)

    let text = await copyAttempt(sentinel, UiohookKey.C)
    if (!text) {
      await sleep(120)
      text = await copyAttempt(sentinel, UiohookKey.Insert)
    }

    if (!text) {
      return {
        text: null,
        error: '没有检测到选中文字。可以重新选择，或在浮窗里直接粘贴。'
      }
    }

    return { text: text.trim(), error: null }
  } catch (error) {
    return {
      text: null,
      error: error instanceof Error ? error.message : '读取选中文字失败。'
    }
  } finally {
    await restoreClipboard(snapshot)
    capturing = false
  }
}
