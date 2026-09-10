# AGENTS.md

Instructions for any coding agent working in this repository: Claude Code, Codex, Copilot,
Cursor, Gemini, whatever the team member happens to be using. Three people work on this
codebase through different tools, so these rules exist to keep the output looking like one
project rather than three.

Read this file first. Read [`README.md`](README.md) for setup and the fuller picture.

## The project

Hospital Management System, CS3022 Software Engineering Laboratory, Semester V, team
Mr. Guys, Jira key `HMS`. A role-based web app covering registration, appointments,
consultation and prescriptions, lab orders, in-patient admission and billing.

Bun workspace, three packages:

```
frontend/    React Router 8 (SSR), React 19, Tailwind CSS 4
backend/     Express 5, TypeScript, Prisma 7 on PostgreSQL
shared/      @hms/shared, Zod contracts imported by both tiers
```

## Rules that apply to every change

1. **UI work follows [`DESIGN.md`](DESIGN.md). It is not optional.** Every colour, spacing,
   type and motion value comes from the tokens defined there and implemented in
   `frontend/app/app.css`. Tailwind's stock palette is switched off, so `bg-blue-500` emits
   nothing. Never hardcode a colour, never write a `dark:` variant, never remove a focus
   outline. Section 13 of that file is the checklist to run before you call UI work done.
2. **Contracts crossing the network live in `shared/`.** Define the Zod schema there, import
   the inferred type on both sides. Do not redeclare a request or response shape locally.
3. **Types on every function signature.** No `any`. Prefer `unknown` and narrow it. ESM only,
   `const` by default, `async`/`await` rather than `.then()` chains.
4. **Errors surface, never get swallowed.** No empty `catch`. Either handle it meaningfully or
   let it propagate.
5. **Do not add a dependency** without a reason that is written down in the pull request. No
   UI component library, no icon package, no state library, no ORM change. The stack is
   settled, see the table in `README.md`. When one is genuinely needed, take the latest
   published version. If the latest clashes with something already installed, take the newest
   version that does not, and name the clash in the pull request.
6. **Never touch `.env` files.** Ask for the variable you need. `backend/.env.example` is the
   only env file that gets committed.
7. **Patient data is synthetic, always.** Nothing resembling a real person goes into a seed,
   a fixture, a test or a screenshot.

## Before you finish

```bash
bun run check        # Biome format and lint across the repo
bun run typecheck    # all three packages
```

Both must be clean. Run them from the repository root. For UI changes, also check the screen
in both themes with the toggle, and at a narrow viewport.

## House style

Four-space indent, 100-column lines, double quotes, semicolons, trailing commas. Biome owns
formatting and import order, so do not hand-format around it. Markdown is excluded from Biome.

Comments explain why, not what. Do not narrate the obvious, and do not leave commented-out
code behind.

## Commits and branches

Conventional Commits with the Jira key appended:

```
<type>[(scope)][!]: <subject> (HMS-<n>)

feat(appointments): add slot generation service (HMS-42)
fix(billing): correct paise rounding on partial payment (HMS-58)
```

Types: `feat` `fix` `docs` `style` `refactor` `perf` `test` `build` `ci` `chore` `revert`.
Scope names the module, not the ticket. Imperative mood, lower case, no trailing full stop.

Branches: `<type>/HMS-<issue>-<slug>`, for example `feat/HMS-42-slot-generation`. Never commit
straight to `main`. Pull request titles use the commit format, since a squash merge takes the
title as the subject line.

## Where to look things up

| Question                          | File                                                    |
| --------------------------------- | ------------------------------------------------------- |
| How anything should look          | [`DESIGN.md`](DESIGN.md)                                |
| Setup, scripts, stack, database   | [`README.md`](README.md)                                |
| Design tokens in code             | `frontend/app/app.css`                                  |
| Theme switching                   | `frontend/app/lib/theme.ts`                             |
| Shared contracts                  | `shared/src/index.ts`                                   |
| Database schema                   | `backend/prisma/schema.prisma`                          |
| Requirements, architecture, plan  | Project charter and report, linked from `README.md`     |

The report is the baseline. Where this repository and the report disagree, the repository is
the thing that needs fixing, unless the team has decided otherwise and recorded it.
