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

type ClipboardSnapshot = Awaited<ReturnType<typeof clipboard.read>>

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

async function restoreClipboard(snapshot: ClipboardSnapshot, previousText: string): Promise<void> {
  try {
    if (snapshot.length > 0) {
      const items: Electron.ClipboardItem[] = []
      for (const item of snapshot) {
        const data: Record<string, Blob | Electron.ClipboardBookmark> = {}
        for (const type of item.types) {
          const value = await item.getType(type)
          data[type] = value as Blob | Electron.ClipboardBookmark
        }
        items.push(new ClipboardItem(data))
      }
      await clipboard.write(items)
      return
    }

    if (previousText) {
      await clipboard.writeText(previousText)
    } else {
      clipboard.clear()
    }
  } catch (error) {
    console.warn('[capture] failed to restore clipboard', error)
    try {
      if (previousText) await clipboard.writeText(previousText)
      else clipboard.clear()
    } catch {
      // Ignore: the clipboard may be locked by another process.
    }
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
  let snapshot: ClipboardSnapshot = []
  let previousText = ''

  try {
    snapshot = await clipboard.read()
    previousText = await clipboard.readText()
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
    await restoreClipboard(snapshot, previousText)
    capturing = false
  }
}
