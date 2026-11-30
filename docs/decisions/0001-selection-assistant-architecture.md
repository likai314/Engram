# 0001: Selection Assistant Architecture

- Status: Accepted
- Date: 2026-11-30

## Context

The first Engram app is a Windows-only selection assistant. The user selects text in another application and asks for a translation, grammar correction, expression polish, or usage explanation. Requirements:

- Runs locally, with internet access only for the configured model API.
- No database server or installer requirement; copying the source folder and running it is acceptable.
- Simple local Profiles isolate history and settings; they are not a security boundary.
- Data should be portable through JSON export/import.
- The model endpoint is OpenAI-compatible and user-configurable.

## Options considered

1. **Electron + built-in SQLite + global input hook** — pure Node/TypeScript stack, mature global hotkeys, tray, clipboard, and transparent windows.
2. **Tauri** — smaller binaries, but requires a Rust toolchain and makes copy-and-run harder for this repository.
3. **Browser extension** — reliable inside browsers, but cannot cover Teams, WeChat, Outlook, or native chat windows.

## Decision

Use Electron 45 with electron-vite and React.

- **Database:** `node:sqlite`, built into Electron 45's Node 24 runtime. It avoids a native `better-sqlite3` rebuild and keeps `npm install` simpler. WAL mode is enabled.
- **Selection capture:** `uiohook-napi` provides the global input hook and simulates `Ctrl+C` (fallback `Ctrl+Insert`). The clipboard is snapshotted first, restored afterwards, and `ClipboardItem`s are reconstructed before writing back because Electron 45 does not allow writing items returned by `clipboard.read()`.
- **Hotkeys:** Electron `globalShortcut`. The menu default is `Alt+Q` and is configurable in Settings; the initial actions use `Ctrl+Alt+1..5`.
- **Storage:** Source mode uses a portable `data/` directory inside the app, gitignored. Packaged builds use Electron `userData`. `ENGRAM_DATA_DIR` overrides both.
- **Secrets:** API keys are encrypted with the asynchronous Electron `safeStorage` API (Windows DPAPI) and stay in the main process.
- **Model transport:** Main-process `fetch` against `{baseUrl}/chat/completions`, SSE parsing, streaming chunks over typed IPC. The default is DeepSeek (`https://api.deepseek.com`, `deepseek-flash`); any OpenAI-compatible endpoint can override it.
- **Portability:** JSON export/import includes Profiles and history, but not API keys or device-specific settings.

## Consequences

- `node_modules` is dominated by Electron (roughly 400 MB); no database server, Python, or Rust is needed.
- Global hotkeys are system-wide and may conflict with other applications. The menu shortcut can be changed in Settings; action shortcuts are fixed for now.
- Clipboard capture has side effects: the clipboard is briefly replaced and restored. Terminals are unsafe because `Ctrl+C` interrupts the running command.
- Elevated target windows cannot be captured from a non-elevated app.
- The automatic selection icon is intentionally deferred until hotkey capture has been verified in real applications, because a global mouse-drag hook is more invasive.
- There is no installer or code signing in this milestone. The supported deployment is copy the source, `npm install`, and `npm run dev`.
