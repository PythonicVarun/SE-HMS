# Hospital Management System (HMS)

Application code for the **CS3022 Software Engineering Laboratory** semester project,
Semester V. Team **Mr. Guys**. Jira project key `HMS`.

A role-based hospital management web application covering the clinical path from patient
registration through appointments, consultation and prescriptions, lab orders, in-patient
admission, and billing.

|                    |                                  |
| ------------------ | -------------------------------- |
| **Project window** | 6 August 2026 → 31 October 2026  |
| **Jira board**     | https://hms-mrguys.atlassian.net |
| **Documentation**  | <TODO>                           |
| **Status**         | Phase 2, frontend scaffolded     |

Requirements, architecture, timeline and process live in the documentation repository.
This repository holds only code. When the two disagree, the report is the baseline and
this repository is the thing that needs fixing.

## Layout

```
frontend/    React Router 8 app (SSR), Tailwind CSS 4
```

Planned, not yet present:

```
backend/     Express API, service layer, RBAC
prisma/      schema.prisma, migrations, seed script
shared/      Zod schemas and types used by both tiers
```

## Getting started

Prerequisites: **Bun 1.3+** (the repository is locked with `bun.lock`). Node 24 also
works if you prefer npm, but do not commit a second lockfile.

```bash
cd frontend
bun install
bun run dev
```

The dev server starts on http://localhost:5173 with hot module reload.

### Scripts

Run these from `frontend/`.

| Script              | What it does                            |
| ------------------- | --------------------------------------- |
| `bun run dev`       | Dev server with HMR                     |
| `bun run build`     | Production build into `frontend/build/` |
| `bun run start`     | Serve the production build              |
| `bun run typecheck` | Generate route types, then run `tsc`    |

Run `bun run typecheck` before pushing. CI will run it too, but the local loop is faster.

### Docker

`frontend/Dockerfile` ships with the React Router template and expects npm with a
`package-lock.json`, which this repository does not have. It will not build until it is
reworked for Bun. Tracked separately; do not treat it as working.

## Stack

Current, as scaffolded:

| Layer    | Choice                                             |
| -------- | -------------------------------------------------- |
| Language | TypeScript 5.9                                     |
| Frontend | React 19 + React Router 8 (framework mode, SSR on) |
| Build    | Vite 8                                             |
| Styling  | Tailwind CSS 4                                     |
| Runtime  | Bun (dev), Node 24 (container)                     |

Planned for the backend, per Section 7 of the report:

| Layer      | Choice                                 |
| ---------- | -------------------------------------- |
| Backend    | Node.js + Express                      |
| ORM        | Prisma                                 |
| Database   | PostgreSQL, SQLite for the test run    |
| Auth       | JWT access + refresh, Argon2id hashing |
| Validation | Zod                                    |
| Testing    | Vitest + Supertest                     |

> The report specifies a React 18 SPA. The scaffold is React 19 with server-side
> rendering enabled, which is a different architecture. Section 7 needs updating, or SSR
> needs turning off, before the design baseline at M2.

## Conventions

Full detail is in Section 9 of the report. The short version:

**Commits** follow [Conventional Commits](https://pythonicvarun.me/blog/master-git-commit-messages-guide)
with the Jira key appended to the subject:

```
<type>[(scope)][!]: <subject> (HMS-<n>)
```

```
feat(appointments): add slot generation service (HMS-42)
fix(billing): correct paise rounding on partial payment (HMS-58)
```

Types: `feat` `fix` `docs` `style` `refactor` `perf` `test` `build` `ci` `chore` `revert`

Scope names the module, not the ticket. Imperative mood, lower case, no trailing full
stop, roughly 72 characters or less.

**Branches** reuse the same types: `<type>/HMS-<issue>-<slug>`, for example
`feat/HMS-42-slot-generation`.

**Pull requests** take the commit format as their title, since a squash merge uses it as
the subject. One approval required, from someone who did not write the code, and CI must
be green.

## Team

| Member          | Roll no. | Primary                           | Secondary         |
| --------------- | -------- | --------------------------------- | ----------------- |
| Shravan Shetty  | 424175   | Frontend, testing & QA            | Backend (support) |
| Sujay Nunna     | 424181   | Documentation & database          | Frontend          |
| Varun Agnihotri | 424187   | Backend, team lead / Scrum master | Database          |

## A note on data

This is coursework. Every patient, doctor and record used in development, testing and the
demo is synthetic. No real patient data goes into this repository or any environment it
runs in.
