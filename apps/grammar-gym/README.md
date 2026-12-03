# Grammar Gym（语法健身房）

面向高中生的 AI 语法训练器。选择语法主题，生成单项选择和词形填空题；题目通过独立解题校验后才进入练习。做错的题自动进入错题本，学生标记的争议题可以由家长或老师修正。

**Status:** MVP. 题库生成、严格校验、练习/反馈、错题本、编辑模式、数据导出已实现。安装包和导入功能尚未实现。

## Stack

- Electron 45 + electron-vite + React 19 + TypeScript
- `node:sqlite`（Electron 内置 Node 24）
- OpenAI-compatible `POST /chat/completions`，默认 DeepSeek
- `react-markdown` + `remark-gfm`

## Requirements

- Windows 10/11
- Node.js 24+
- npm
- DeepSeek API Key（可选；不配置时使用内置演示题）
- 生成题目时需要网络

## Run from source

```powershell
cd apps/grammar-gym
npm install
npm run dev
```

`npm run dev` 会先运行 `npm run setup`，在 Electron 二进制缺失时自动下载。如果 GitHub 较慢：

```powershell
$env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
npm run setup
```

To run the built app instead:

```powershell
npm run build
npm start
```

## First run

1. 首次启动默认是**演示模式**，13 个语法主题都有内置示例题，不需要 API Key。
2. 打开**设置**，填写 DeepSeek API Key，点“保存 Key”。保存成功后会自动切换到 DeepSeek 出题。
   - 保存后输入框会清空，但 Key 已加密保存在本机；重启后留空即可，不需要重新填写。
   - 在 Key 输入框按 Enter 也可以保存。
3. 默认配置：
   - Base URL: `https://api.deepseek.com`
   - Model: `deepseek-flash`
4. 点“测试已保存的连接”确认网络和 Key 可用。
5. 回到**开始练习**，选择主题、题量、难度和题型。

## 关闭与托盘

点击窗口右上角关闭按钮不会退出应用，而是隐藏到系统托盘，当前练习状态会保留。点击托盘图标或托盘菜单里的“打开 Grammar Gym”可以恢复窗口；需要完全退出时使用托盘菜单里的“退出”。

## 账户

- 左侧账户按钮可以切换、新建、重命名和删除本地账户。
- 每个账户的练习记录、错题、统计、待修正和每日目标彼此隔离。
- API Key、Base URL 和模型设置在本机共享，切换账户不需要重新填写 Key。
- 首次启动自动创建“默认账户”；至少保留一个账户。
- 旧版单账户数据升级时会自动归入“默认账户”。

## 出题与严格校验

每次练习会先检查本地缓存；不够时按主题生成，流程是：

1. 按语法规则卡生成一批题（默认 5 题）。
2. 结构校验：4 个选项、唯一答案、题干有空格、解析非空、选项不重复。
3. 独立解题：把题目交给另一轮模型，只问题目、不告诉它答案。
4. 答案一致才入库；不一致、低质量或重复的题直接丢弃。
5. 缓存通过校验的题，后续练习优先复用未做过的题。

严格模式会增加一次模型调用，生成会慢一些，但能挡住大部分“答案写错”的题。AI 仍然可能出错，所以每道题都有“这题有问题”。

## 编辑模式

学生端只能标记题目，不能直接改答案。家长/老师在**设置 → 学习设置**打开“编辑模式”后：

- 左侧出现“待修正”，列出被标记的题目和原因。
- 可以修改题干、选项、正确答案、可接受答案和解析。
- 修正后题目状态变为 `corrected`，版本号 +1，之后重新进入练习。
- 被修正的演示题不会被下一次启动覆盖。

## 内容

所有运行时内容都在 app 内，不读取仓库的 `knowledge/`，也不依赖其他 app：

```text
content/
├── grammar-tree.json       # 语法树、主题 ID、学段、难度
├── topics/*.md             # 每个主题的规则卡（同时用于出题提示词）
├── questions/seed.json     # 演示题
└── curriculum-outline.md   # 三年语法顺序参考，不参与运行时
```

`grammar-tree.json` 是运行时主题源；`curriculum-outline.md` 只是阅读参考。当前 13 个主题都有规则卡和演示题，练习页全部可选。新增主题时：

1. 在 `grammar-tree.json` 添加主题。
2. 在 `content/topics/` 添加同名规则卡。
3. 可选：在 `seed.json` 添加演示题。
4. 主题是否可用由规则卡是否存在自动判断。

## Data

- 开发模式数据库：`data/grammar-gym.db`，gitignored。
- 打包后使用 Electron `userData` 目录。
- 可用 `GRAMMAR_GYM_DATA_DIR` 覆盖数据目录。
- 账户、练习记录、错题、标记和账户设置都按 `profile_id` 隔离；题库内容共享。
- 设置 → 数据可以导出 JSON 备份，不包含 API Key。
- API Key 用 Electron `safeStorage` 加密后保存在本机；不会发送给渲染进程，也不会进入导出文件。
- 当前版本暂不支持导入。

## Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | 检查 Electron 后启动开发应用 |
| `npm run build` | 构建 main、preload、renderer |
| `npm start` | 检查 Electron 后预览构建产物 |
| `npm run typecheck` | 类型检查 |
| `npm test` | Vitest |
| `npm run setup` | 下载/校验 Electron 二进制 |

## Architecture

```text
src/main/      app lifecycle, SQLite, content loading, LLM, generation, IPC
src/preload/   typed `window.grammarGym` bridge
src/renderer/  React UI
src/shared/    types, validation, grading, API contract
content/       app-local grammar tree, rule cards, demo questions
```

Session flow:

```text
select topics -> check cache -> generate missing -> structural check
-> independent solver -> save verified -> session -> feedback -> wrongbook
```

## Known limitations

- 只实现单选和词形填空；整篇语法填空、翻译、写作尚未实现。
- 演示模式每个主题只有 3—6 道示例题；题量不够时会少于请求数，配置 API Key 可以生成更多。
- 严格模式依赖模型自检，不能保证 100% 正确；请使用“这题有问题”兜底。
- 没有安装包、代码签名或自动更新。
- 没有云同步或数据导入；账户数据只在本机。
- 内容自带在 app 内，和仓库 `knowledge/` 的共享约定不同；这是为了保证两个 app 可以独立运行。
