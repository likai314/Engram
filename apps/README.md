# Apps

Each subdirectory is an independently deployable tool or application.

## Registry

See [../docs/apps.md](../docs/apps.md) for the list of apps and their status.

## Adding an app

1. Create `apps/<app-name>/` using kebab-case.
2. Add `README.md` covering: purpose, stack, local setup, build, deploy.
3. Add `.gitignore`.
4. Make it runnable from a clean checkout using only the documented steps.
5. Register it in `docs/apps.md`.
6. Optionally add `AGENTS.md` (see below).

## When to add an app `AGENTS.md`

The root `AGENTS.md` is authoritative, and every app's `README.md` is required. Add an app-level `AGENTS.md` only when one of these is true:

- The app has non-obvious commands or environment requirements that `README.md` cannot express clearly.
- The app has boundaries agents repeatedly violate, such as generated files or deployment limits.
- The app's stack conflicts with the root conventions and needs a local override.

When you add one:

- Keep it under 30 lines.
- Document only the delta; do not repeat root rules.
- Start with a scope note such as `> Scope: apps/<app-name>/. Root AGENTS.md still applies.`
- Prefer linking to `README.md` over duplicating commands.

Do not create an app-level `AGENTS.md` just to restate repository-wide rules.

## Template

```text
apps/<app-name>/
├── README.md
├── AGENTS.md        # optional, deltas only
├── .gitignore
└── src/
```

## Rules

- Self-contained: no direct source imports across apps.
- One lockfile per app.
- No secrets, build outputs, or dependencies committed.
- Deploy configuration lives inside the app directory.
- Repository-wide rules come from the root `AGENTS.md`; app files must not contradict them.
