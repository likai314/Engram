# Engram

An English learning assistant: a monorepo of deployable learning tools and the shared knowledge behind them.

## Structure

Engram is a monorepo of deployable apps, shared learning content, project docs, and repository scripts. See [docs/repository.md](docs/repository.md) for the full layout and [AGENTS.md](AGENTS.md) for the repository contract.

## Local setup

Two context files are local-only and gitignored. If they already exist, use them and do not overwrite or recreate them. If they are missing, create them from the committed templates:

```powershell
if (-not (Test-Path PROJECT_CONTEXT.md)) { Copy-Item PROJECT_CONTEXT.template.md PROJECT_CONTEXT.md }
if (-not (Test-Path USER.md)) { Copy-Item USER.template.md USER.md }
```

Fill in `PROJECT_CONTEXT.md` with project context and `USER.md` with your profile. Both files stay on your machine and are never committed. They are gitignored, so Git-aware indexing may not surface them; read them directly by path.

Enable the repository's Git hooks (blocks local context files and validates commit messages):

```powershell
git config --local core.hooksPath .githooks
```

On macOS/Linux, also run `chmod +x .githooks/*` once after cloning.

## Status

Scaffolding. Apps will be added under `apps/`.

## License

Apache License 2.0. See [LICENSE](LICENSE).
