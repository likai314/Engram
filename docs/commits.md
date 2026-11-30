# Commit Messages

Engram follows [Conventional Commits](https://www.conventionalcommits.org/). This file defines the repository-specific rules.

## Format

```text
<type>(<scope>)!: <subject>

<body>

<footer>
```

- `type` — required, lowercase, from the list below.
- `scope` — optional, lowercase, kebab-case. Use the app name for app changes; omit it for repository-wide changes.
- `!` — optional, marks a breaking change.
- `subject` — required, imperative mood, lowercase first letter, no trailing period, at most 72 characters.
- `body` — optional, separated by a blank line. Explain why, not what. Wrap at 72 characters.
- `footer` — optional. Use `Refs: #123` or `BREAKING CHANGE: ...`.

## Types

| Type | Use for |
|------|---------|
| `feat` | A new feature |
| `fix` | A bug fix |
| `docs` | Documentation only |
| `style` | Formatting or whitespace; no behavior change |
| `refactor` | Code change that neither fixes a bug nor adds a feature |
| `perf` | Performance improvement |
| `test` | Adding or fixing tests |
| `build` | Build system or dependencies |
| `ci` | CI configuration |
| `chore` | Maintenance, scaffolding, tooling |
| `revert` | Reverting a previous commit |

## Scope

- App change: use the app directory name.
  `feat(vocab-trainer): add spaced repetition`
- Repository-wide change: omit the scope.
  `chore: scaffold repository structure and conventions`
- Documentation or content change: use `docs` or `knowledge`.
  `docs: add commit message conventions`
- Keep scopes lowercase and kebab-case.

## Examples

```text
feat(vocab-trainer): add spaced repetition
fix(reading-helper): handle empty input
docs: add commit message conventions
chore: scaffold repository structure and conventions
refactor(knowledge): normalize frontmatter keys
test(vocab-trainer): cover empty review queue
feat(api)!: remove legacy endpoint
```

## Rules

- One logical change per commit. Do not mix formatting, refactoring, and features.
- Write in English, consistent with the repository language policy.
- Do not commit secrets, local context files, or build outputs.
- Use `revert: <subject>` with the original commit hash in the body when reverting.
- Do not commit or push unless the user asks.

## Enforcement

`.githooks/commit-msg` validates the subject line with this regex:

```text
^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: [a-z][^.]{0,70}[^.]$
```

Git-generated messages are allowed: `Merge ...`, `Revert ...`, and autosquash markers (`fixup!`, `squash!`, `amend!`). Bypass with `git commit --no-verify` when necessary, but do not use it to avoid the format.
