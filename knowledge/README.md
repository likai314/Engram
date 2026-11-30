# Knowledge

Shared English learning content. Apps consume this content; it is not code.

## Topics

| Directory | Content |
|-----------|---------|
| `vocabulary/` | Words, roots, collocations |
| `grammar/` | Grammar points |
| `reading/` | Reading passages and close-reading notes |
| `listening/` | Listening material |
| `speaking/` | Speaking and pronunciation |
| `writing/` | Writing templates and feedback |
| `methods/` | Learning methods and study notes |

Create additional topics as needed.

## File conventions

- One concept per file, kebab-case, e.g. `present-perfect.md`.
- Markdown with YAML frontmatter:

```yaml
---
title: Present Perfect
level: B1            # A1 | A2 | B1 | B2 | C1 | C2
tags: [tense, grammar]
source: "https://example.com"
updated: 2026-11-30
---
```

- English examples first; add Chinese translations where they help.
- Cite sources and licenses for external material.
- Do not store personal or sensitive data.

## Consuming content

Apps should read from this directory at build time or copy content via a script. Do not duplicate content inside apps.
