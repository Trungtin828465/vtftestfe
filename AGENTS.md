# Frontend Working Rules

Before making any change in this repository, read and follow:

- `.claude/docs/frontend-rules.md` (committed copy; `.codex/skills/xnk-frontend/SKILL.md` is git-ignored and may be missing or outdated)
- `CLAUDE.md` for project commands, document-workflow pitfalls, and what must not be done without explicit approval.

The rules file is the source of truth for frontend RBAC UI, translations, API contracts, loading/error states, pagination, responsive design, email workflows, and verification. Every new visible feature must have permission handling and translation coverage.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
