# AGENTS.md

Instructions for AI coding agents (OpenCode, Codex, Cursor, Copilot, etc.).
**Read this file before starting a task.** It is the authoritative repository-wide contract. Nested `AGENTS.md` files are optional and may not be loaded by every tool; app-specific details live in each app's `README.md`.

Keep this file short and stable. Move changing details to `docs/`, `apps/README.md`, or `knowledge/README.md`.

## Project

Engram is an English learning monorepo: deployable apps in `apps/`, shared content in `knowledge/`, and project docs in `docs/`. Content is the source of truth; apps consume it. For the project index, see `PROJECT_CONTEXT.md` (local) or `PROJECT_CONTEXT.template.md`.

## Local context

`PROJECT_CONTEXT.md` and `USER.md` are local-only and gitignored, so indexing tools may not list them. Check the filesystem first. If they exist, read them and do not tell the user to copy the templates. Only when they are missing, point to `PROJECT_CONTEXT.template.md` and `USER.template.md`.

## Contract

1. **Monorepo.** All apps live under `apps/` in this repository. Do not create nested Git repositories or run `git init` inside `apps/`. If an app ever needs its own repository, use a submodule and record an ADR.
2. **Self-contained apps.** No direct source imports across apps. Each app owns its dependencies, lockfile, `.gitignore`, and deploy configuration.
3. **Documented commands.** Never guess. Read the app's `README.md` (and `AGENTS.md` if present) before running anything, and work from the app directory. To add an app, follow `apps/README.md`.
4. **No secrets or local data.** Never commit `.env`, tokens, cookies, personal records, `PROJECT_CONTEXT.md`, or `USER.md`. `.githooks/pre-commit` enforces the last two.
5. **No generated or large files.** Keep `node_modules/`, `dist/`, `build/`, `.venv/`, and `__pycache__/` out of Git. Use links or Git LFS for audio, video, and large PDFs; ask before committing files over 5 MB.
6. **Minimal, verifiable changes.** Do not refactor unrelated code or upgrade unrelated dependencies. A task is done when the app builds or starts as documented, tests pass, and docs match.
7. **English first.** Docs, comments, and commit messages are English; use Chinese only where it adds clarity.
8. **Ask before destructive changes.** Confirm before deleting, renaming, migrating, force-pushing `main`, or rewriting pushed history.

## Git

- Follow Conventional Commits, e.g. `feat(vocab-trainer): add spaced repetition` or `chore: scaffold repository structure and conventions`. Full rules: `docs/commits.md`; `.githooks/commit-msg` enforces them.
- One logical change per commit. Do not mix formatting or unrelated edits.
- Do not commit or push unless explicitly asked.

## Agent boundaries

- Do not modify global Git config, credentials, or SSH settings; use `--local`.
- Do not run `rm -rf`, `git reset --hard`, or `git clean -fdx` without explicit confirmation.
- Do not install global tools; prefer project-local dependencies.
- Do not put critical rules only in nested `AGENTS.md` files.

## Environment

Windows 11 + PowerShell 7. Prefer Node.js or Python scripts; provide `.ps1` or cross-platform alternatives for shell scripts. Use relative paths. Text files are UTF-8 without BOM.

See `docs/repository.md` for the current layout, `knowledge/README.md` for content format, `docs/README.md` for docs and ADRs, and `apps/README.md` before adding an app.
