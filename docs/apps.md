# App Registry

Every app under `apps/` must be registered here.

| App | Purpose | Stack | Local run | Deploy | Status |
|-----|---------|-------|-----------|--------|--------|
| `selection-assistant` | Windows 划词翻译、语法订正、表达润色、用法解释 | Electron + React + TypeScript + `node:sqlite` + DeepSeek-compatible API | `npm install && npm run dev` | Copy the source folder, run `npm install`, then `npm run dev` | MVP core (hotkeys) |
| `grammar-gym` | 高中生 AI 语法训练器：选主题、生成题目、严格校验、错题本 | Electron + React + TypeScript + `node:sqlite` + DeepSeek-compatible API | `npm install && npm run dev` | Copy the source folder, run `npm install`, then `npm run dev` | MVP |
