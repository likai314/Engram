# Repository Layout

Current layout of the Engram monorepo. Update this file when the structure changes.

```text
Engram/
├── AGENTS.md                     # repository-wide agent contract
├── PROJECT_CONTEXT.template.md   # committed template
├── PROJECT_CONTEXT.md            # local-only, gitignored
├── USER.template.md              # committed template
├── USER.md                       # local-only, gitignored
├── README.md
├── LICENSE
├── .gitignore
├── .gitattributes
├── .githooks/
│   ├── commit-msg               # validates commit messages
│   └── pre-commit               # blocks local-only files
├── apps/
│   ├── README.md
│   └── <app-name>/              # one deployable unit
│       ├── README.md            # required
│       ├── AGENTS.md            # optional, deltas only
│       ├── .gitignore           # required
│       ├── data/                # local-only runtime data, gitignored
│       ├── resources/           # small static assets
│       ├── scripts/             # setup and local helpers
│       └── src/
├── knowledge/
│   ├── README.md
│   └── <topic>/                 # vocabulary, grammar, reading, ...
├── docs/
│   ├── README.md
│   ├── apps.md                  # app registry
│   ├── commits.md               # commit message rules
│   ├── repository.md            # this file
│   └── decisions/               # ADRs
└── scripts/                     # repository-level scripts
```

## Contracts

Each app follows `apps/README.md`; learning content follows `knowledge/README.md`; documentation and ADRs follow `docs/README.md`.

`PROJECT_CONTEXT.md` and `USER.md` are local-only. Check the filesystem before assuming they are missing; Git-aware indexing may not list them.
