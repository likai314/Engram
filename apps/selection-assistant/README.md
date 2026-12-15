# Selection Assistant

Windows 划词翻译和写作助手。在任意应用里选中文字，按全局热键呼出浮窗，按需翻译、语法订正、表达润色或解释用法；结果按本地 Profile 隔离保存。

**Status:** MVP core. Global hotkeys, the popup, six actions, history (new entries for grammar/polish only), and export/import are implemented. Real-application selection capture still needs manual verification. The automatic selection icon is not wired yet.

## Stack

- Electron 45 + electron-vite + React 19 + TypeScript
- `node:sqlite` (Electron's built-in Node 24), WAL mode
- `uiohook-napi` for global input and clipboard capture
- OpenAI-compatible `POST /chat/completions`, SSE streaming

The default backend is DeepSeek: `https://api.deepseek.com` with model `deepseek-flash`. Any OpenAI-compatible endpoint can be used by changing the values in Settings.

## Requirements

- Windows 10/11 x64
- Node.js 24+ (tested with Node 24.15)
- npm
- Network access to your OpenAI-compatible endpoint

## Run from source

```powershell
cd apps/selection-assistant
npm install
npm run dev
```

`npm run dev` runs `npm run setup` first. The setup script downloads the Electron binary when it is missing. If GitHub is slow:

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm run setup
```

First launch: create a local Profile, open Settings, and paste the API key. The Base URL and model are pre-filled with the DeepSeek defaults (`https://api.deepseek.com`, `deepseek-flash`). Then select text in another app and press `Alt+Q`.

To run the built app instead:

```powershell
npm run build
npm start
```

## Hotkeys

| Key | Action |
|-----|--------|
| `Alt+Q` | Open the action menu (customizable in Settings → 快捷键) |
| `Ctrl+Alt+1` | Translate to Chinese |
| `Ctrl+Alt+2` | Translate to English |
| `Ctrl+Alt+3` | Grammar correction |
| `Ctrl+Alt+4` | Expression polish |
| `Ctrl+Alt+5` | Explain usage |
| `Ctrl+Alt+6` | Polite wording |

Hotkeys are global. The menu shortcut is configurable in Settings; the action shortcuts are fixed for now.

## Popup

- Opens in the bottom-right corner of the active display, out of the reading area.
- Summoning raises it to the top, including over fullscreen apps. While summoned it keeps reasserting that level so an actively updating fullscreen app does not cover it. Clicking another window releases the topmost level so it can be covered.
- While visible it has a taskbar entry; click the taskbar icon, click the popup, or press the menu shortcut to bring it back.
- Drag it by the title bar; while it stays open, later updates keep the position you chose.
- Drag any window edge or corner to resize it. Manual resizing pauses automatic height fitting for that popup session; content that grows still expands the window, and content taller than the window scrolls instead of being clipped. Close and reopen to return to auto-height.
- Close it with the `×` button (or `Esc`); the next summon returns to the default corner.
- Clicking outside does not close it.
- Grammar, polish, and polite-wording results show the clean final text first; deletion/addition marks are shown by default under “查看差异” and can be collapsed.
- Default action: English words and short phrases translate to Chinese; English sentences and paragraphs use grammar correction; Chinese translates to English; balanced mixed input translates to Chinese; otherwise the dominant language decides which action set is shown.

## Learning summary

History → 学习总结 analyzes the newest 20 grammar-correction and expression-polish records and returns an overall assessment, separate issue cards with examples and concrete fixes, and practice priorities. Old translations and explanations are ignored. The prompt is capped at about 12,000 characters, so a large history does not make every request slower. Generating a summary does not add a history entry.

## Mock LLM

The app can run without a real API key against the local mock server:

```powershell
npm run mock
```

In Settings use:

```text
Base URL: http://127.0.0.1:8787/v1
Model:    mock
API key:  test
```

## Logs

Chromium's native log threshold is set to FATAL, so harmless Windows network-service errors such as `DNS config watch failed` (which Chromium would otherwise print to stderr even when logging to a file) do not appear in the `npm run dev` terminal. Fatal Chromium messages are written to `logs/chromium.log` under the app's data directory (`%APPDATA%\Selection Assistant\logs`, or the legacy `Engram Selection Assistant` folder); the file is cleared at each launch. The app's own errors still print to the terminal. Set `SELECTION_ASSISTANT_CHROMIUM_LOG=stderr` before launching to restore Chromium's default verbose logging in the terminal.

## Data

- Source mode stores data in `data/` inside this app directory. It is gitignored.
- Override with `ENGRAM_DATA_DIR` for tests or an external data folder.
- A future packaged build uses Electron's `userData` directory.
- Settings → Data can export all Profiles or the current Profile to JSON and import it on another device.
- Export does **not** include API keys; re-enter them after moving data.
- API keys are encrypted with Electron `safeStorage` (Windows DPAPI) and never sent to the renderer. The key is not stored in the repository.

## Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Setup + start the dev app |
| `npm run build` | Build main, preload, and both renderer pages |
| `npm start` | Setup + preview the built app |
| `npm run typecheck` | Type-check the Node and web projects |
| `npm test` | Run Vitest |
| `npm run mock` | Start the local mock LLM on port 8787 |
| `npm run setup` | Download/verify the Electron binary |

## Architecture

```text
src/main/      app lifecycle, SQLite, settings, hotkeys, capture, LLM, IPC, tray
src/preload/   typed `window.engram` bridge
src/renderer/  main window and the selection popup
src/shared/    types, action registry, text helpers, SSE parser
```

Capture flow:

1. Global hotkey fires.
2. Snapshot the clipboard.
3. Write a sentinel value and simulate `Ctrl+C` (fallback: `Ctrl+Insert`).
4. Poll for copied text, then restore the clipboard.
5. Open the popup with the captured text.

## Known limitations

- The automatic selection icon is not implemented yet; only hotkeys are active.
- Selecting new text does not auto-refresh an open popup until you press the menu shortcut.
- Do not use the hotkey in a terminal. `Ctrl+C` may interrupt the running command.
- Elevated target windows cannot be captured by a non-elevated app.
- Some self-drawn UIs and VS Code's integrated terminal may not expose a copyable selection.
- Clipboard restore reconstructs Electron `ClipboardItem`s; exotic custom formats may not survive.
- There is no installer or code signing; run from source.
- Action shortcut customization is not built yet; the menu shortcut is configurable.

## Privacy

Selected text is sent only to the OpenAI-compatible endpoint configured in Settings. New grammar correction and polish entries stay in the local SQLite database; new translations, usage explanations, and polite wording are not recorded. Older translation and explanation entries remain visible and exportable. 学习总结 sends the newest grammar/polish records to the configured endpoint; it does not send the full history. There is no telemetry.

## Verification

- `npm run typecheck` passes.
- `npm test`: 55 tests pass.
- `npm run build` passes.
- Headless smoke test: profile creation, API configuration, mock streaming, and history persistence.
- Manual capture verification is still needed in Chrome/Edge, Teams, WeChat, Outlook, and VS Code chat.

## Manual capture checklist

- [ ] Select text in Chrome/Edge, press the menu shortcut (`Alt+Q` by default); the popup opens at the bottom-right of the active display.
- [ ] In a fullscreen app that keeps updating, summon the popup; it stays above. Click the fullscreen app, then use the taskbar icon or shortcut to bring the popup back.
- [ ] Click another window over the popup; it can be covered. Click the popup to bring it back to the front.
- [ ] Drag the popup by its title bar; the height shrinks to fit short results and scrolls long ones.
- [ ] Drag a popup edge or corner to resize it; content reflows and scrolls. Close and reopen to restore automatic height.
- [ ] Confirm the popup does not steal focus from the source application.
- [ ] Open with a word, an English sentence, and Chinese text; confirm the default action runs automatically.
- [ ] With the popup still open, select another sentence in the source app and press the menu shortcut; the same popup updates in place.
- [ ] Close it with `×`, summon it again, and confirm it returns to the bottom-right corner.
- [ ] Press `Ctrl+Alt+1` with the same selection; translation starts automatically.
- [ ] Repeat in Teams, WeChat, Outlook, and VS Code chat.
- [ ] After each capture, confirm the previous clipboard content is restored.
- [ ] Try a word and a paragraph; confirm the word response shows the English definition before the Chinese one.
- [ ] For grammar and polish, check the clean “最终结果” first; the marked changes are expanded by default and can be collapsed.
- [ ] For grammar and polish, check both “copy result only” and “copy result + explanation”.
- [ ] On English text, run “客气用语”; confirm the polite version and its notes are shown.
- [ ] Check Settings → History; new entries are recorded for grammar correction and polish only, while older translation/explanation entries still appear.
- [ ] In History, click 学习总结 after a few grammar/polish runs; confirm it summarizes recurring issues and offers reusable suggestions.
