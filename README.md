# Hospital Management System (HMS)

Application code for the **CS3022 Software Engineering Laboratory** semester project,
Semester V. Team **Mr. Guys**. Jira project key `HMS`.

A role-based hospital management web application covering the clinical path from patient
registration through appointments, consultation and prescriptions, lab orders, in-patient
admission, and billing.

|                    |                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------- |
| **Project window** | 6 August 2026 → 31 October 2026                                                         |
| **Deployment**     | https://se-hms.pythonicvarun.me                                                         |
| **Jira board**     | https://hms-mrguys.atlassian.net                                                        |
| **Documentation**  | [Project Charter](https://cdn.pythonicvarun.me/nitanp/projects/hms/project-charter.pdf) |
| **Design system**  | [DESIGN.md](DESIGN.md), followed by every screen                                        |
| **Agent rules**    | [AGENTS.md](AGENTS.md), read it before pointing a coding agent at this repo             |
| **Status**         | Phase 2, frontend scaffolded                                                            |

Requirements, architecture, timeline and process live in the documentation repository.
This repository holds only code. When the two disagree, the report is the baseline and
this repository is the thing that needs fixing.

## Layout

A Bun workspace with three packages.

```
frontend/                   React Router 8 app (SSR), Tailwind CSS 4
backend/                    Express 5 API, TypeScript
shared/                     @hms/shared, Zod contracts used by both tiers
backend/prisma/             schema.prisma and migrations
backend/prisma.config.ts    Prisma CLI config, holds the migrate connection URL
biome.json                  Formatter and linter config for the whole repository
DESIGN.md                   Design system: tokens, component specs, accessibility rules
AGENTS.md                   Working rules for coding agents, whichever tool a member uses
```

Section 7 of the report puts Prisma at the repository root. It lives under `backend/`
instead, because the backend is the only consumer, the CLI is a backend dependency, and
the generated client has to resolve from `backend/node_modules`. A root `prisma/` would
mean passing `--schema` on every command.

## Getting started

Prerequisites: **Bun 1.3+**. One `bun.lock` at the root covers all three packages, so
install once from the root and never inside a package directory.

```bash
bun install                                 # installs all three, then builds shared
cd frontend && bun run dev                  # http://localhost:5173
cd backend  && bun run dev                  # http://localhost:4000
```

`bun install` runs a `postinstall` that builds `shared/`, because `backend` and
`frontend` resolve `@hms/shared` through its compiled `dist/`. If you edit `shared/`,
rebuild it with `bun run build:shared` from the root, or leave `bun run dev` running
inside `shared/` to rebuild on save.

The API answers on two routes of its own, plus the auth pair described below:

```bash
curl localhost:4000/         # {"service":"hms-api","message":"Hello from the HMS API"}
curl localhost:4000/health   # {"status":"ok","uptime":1.56}
```

Set `PORT` to move the API off 4000. An unparseable value fails at startup rather than
silently falling back.

### Podman Compose

Start the frontend, API, Postgres, and Redis cache with a generated local signing secret:

```bash
JWT_SECRET="$(openssl rand -base64 48)" podman compose up --build
```

Open http://localhost:8080. Caddy routes API requests through the same origin so the
authentication cookie works in the browser. Postgres data persists in the
`postgres-data` volume; Redis holds short lived auth cache entries. `podman compose down -v`
removes the database volume.

### Scripts

#### NFR-8 demo seed and service coverage

Apply migrations to a disposable PostgreSQL database whose name contains `demo` or `test`, then
run the synthetic demo seed from the repository root:

```bash
DATABASE_URL='postgresql://…/hms_demo' bun run seed:demo
```

The seed creates 5,000 synthetic patients with 20,000 historical appointments, one patient with no
appointments, a doctor with availability and all 16 half-hour slots booked from 09:00 to 17:00 next
Monday, and an unpaid invoice issued 45 days ago. The schema has no invoice due-date field, so the
invoice age is the overdue example. Seed rows use the `NFR8DEMO` marker. A complete repeat is a
no-op; partial data is reported and left untouched. The database-name check prevents accidental
seeding of a regularly named database.

The backend CI test job runs the unit and integration suite with Bun coverage, enforces at least
60% aggregate service-layer line coverage, and uploads `coverage/lcov.info` as a workflow artifact.
Run the same gate locally with `bun run --filter backend test:coverage`.

#### NFR-1 performance check

Use a disposable PostgreSQL database with `perf` in its name. Apply migrations, choose an existing
doctor and user for booking rows, then seed and benchmark the API connected to that database:

```bash
HMS_PERF_DATABASE_URL='postgresql://…/hms_perf' HMS_PERF_DOCTOR_ID=1 HMS_PERF_BOOKED_BY_USER_ID=1 \
  bun run --filter backend perf:seed
HMS_PERF_BASE_URL=http://localhost:4000 \
  HMS_PERF_ENDPOINTS='/public/overview,/doctors/directory?page=1&pageSize=20' \
  bun run --filter backend perf:benchmark
```

The seed adds 5,000 synthetic patients and 20,000 appointments in tagged batches. It refuses a
database whose name lacks `perf`, checks the configured foreign keys, and refuses partial or
existing tagged data instead of deleting records. The benchmark warms each endpoint, then records
100 requests by default and exits nonzero if any request fails, p95 reaches 500 ms, or a response
reaches 1 second. Set `HMS_PERF_BEARER_TOKEN` for protected routes and `HMS_PERF_ENDPOINTS` to
include the list routes under evaluation. Save the printed JSON with the test environment as the
NFR-1 report; measurements depend on the database and host and are not portable between runs.

Every package uses the same script names, run from its own directory.

| Script              | `frontend/`                             | `backend/`                     | `shared/`        |
| ------------------- | --------------------------------------- | ------------------------------ | ---------------- |
| `bun run dev`       | Dev server with HMR                     | Dev server, reloads on change  | `tsc --watch`    |
| `bun run build`     | Production build into `frontend/build/` | `tsc` into `backend/dist/src/` | `tsc` to `dist/` |
| `bun run start`     | Serve the production build              | Run the compiled server        | n/a              |
| `bun run typecheck` | Generate route types, then run `tsc`    | `tsc --noEmit`                 | `tsc --noEmit`   |

From the root:

| Script                 | What it does                              |
| ---------------------- | ----------------------------------------- |
| `bun run typecheck`    | Typecheck all three packages              |
| `bun run build:shared` | Rebuild `shared/` after a contract change |

Run `bun run typecheck` before pushing. CI will run it too, but the local loop is faster.

#### Playwright UI smoke tests

Start the backend with its test database and Redis available, then run:

```bash
bunx playwright install chromium # once per Playwright browser version
HMS_E2E_ROLE_USERS='{"PATIENT":{"email":"...","password":"..."},"DOCTOR":{"email":"...","password":"..."},"RECEPTIONIST":{"email":"...","password":"..."},"ADMIN":{"email":"...","password":"..."},"SUPER_ADMIN":{"email":"...","password":"..."},"LAB_TECHNICIAN":{"email":"...","password":"..."},"PHARMACIST":{"email":"...","password":"..."}}' bun run test:e2e
```

The runner starts the frontend dev server on port 5173 when one is not already running. Role
dashboard checks are skipped when that role is missing from `HMS_E2E_ROLE_USERS`. The signup test
creates a synthetic patient in the configured test database. Password-reset UI state is tested with
a mocked `202` response; SMTP delivery is outside this smoke suite. Set `HMS_E2E_BASE_URL` to test
an already-running app instead of starting the local frontend.

### Shared contracts

`shared/` is the single definition of anything that crosses the network. A Zod schema
lives there, both tiers import it, and the inferred type keeps them in step.

```ts
// shared/src/index.ts
export const healthResponseSchema = z.object({
    status: z.literal("ok"),
    uptime: z.number().nonnegative(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
```

The backend asserts its response bodies against those types with `satisfies`, so a
payload that drifts from the contract fails to compile rather than failing in the
browser. The frontend parses responses with the schema when it starts calling the API.

Keep it free of runtime dependencies beyond Zod. It is imported by a browser bundle as
well as by Node.

### Database

Prisma 7 with PostgreSQL. The schema is bare on purpose: a generator and a datasource,
no entities. Models come from Section 8 of the report.

The backend environment is committed as a dotenvx-encrypted `backend/.env`. To run it,
install dependencies and export the private key shared by the team:

```bash
export DOTENV_PRIVATE_KEY="..."
bun install
```

Keep `DOTENV_PRIVATE_KEY` out of git and your shell history. If you need a new local
environment, copy `backend/.env.example` to `backend/.env` and run
`bunx @dotenvx/dotenvx encrypt -f backend/.env`; share the generated private key through
your team secret manager, never through the repository.

```bash
cd backend
bun run db:generate   # generate the client into src/generated/prisma
bun run db:migrate    # create and apply a migration
```

| Script                | What it does                             |
| --------------------- | ---------------------------------------- |
| `bun run db:generate` | Regenerate the client from the schema    |
| `bun run db:migrate`  | `prisma migrate dev`, for local work     |
| `bun run db:deploy`   | `prisma migrate deploy`, for CI and prod |
| `bun run db:studio`   | Browse the data in Prisma Studio         |

The generated client is **not** committed. Run `db:generate` after cloning and after any
schema change, or the backend will not typecheck.

Two things differ from Prisma 6, which most tutorials still describe:

- The connection URL is no longer in `schema.prisma`. Migrate reads it from
  `prisma.config.ts`, and the runtime client receives it through a driver adapter.
- `PrismaClient` is constructed with an adapter. See `backend/src/db.ts`. Swapping
  Postgres for SQLite in the test run is a change of adapter there, nothing else.

### Authentication

One login endpoint for all seven roles. Nothing in the request picks a role, the row in
`users` decides, and the role comes back in the response.

| Endpoint             | What it does                                     |
| -------------------- | ------------------------------------------------ |
| `POST /auth/login`   | Email and password in, access token and user out |
| `POST /auth/refresh` | Spends the refresh cookie, issues a new pair     |
| `POST /auth/password-reset/request` | Emails a short-lived reset link |
| `POST /auth/password-reset/confirm` | Changes the password using the reset token |

```bash
curl -i -c jar.txt localhost:4000/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"someone@example.invalid","password":"..."}'

curl -b jar.txt -c jar.txt -X POST localhost:4000/auth/refresh
```

Password reset email uses SMTP. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`,
`MAIL_FROM`, and `PASSWORD_RESET_URL` in the backend environment. The URL points to the
frontend page that accepts the `token` query parameter. Reset tokens expire after 15 minutes
and can only be used once.

Passwords are Argon2id at OWASP's 19 MiB, two pass, one lane setting. The access token is
a 15 minute HS256 JWT carrying an id and a role and nothing else, returned in the body for
the client to keep in memory. The refresh token is 32 random bytes in an httpOnly,
`SameSite=Strict` cookie scoped to `/auth`, good for 7 days, and only its sha256 reaches
the database.

Refresh rotates. Every call spends the token it was handed and writes a new one in the
same transaction. A token that turns up twice revokes every session that user has, since
a stolen cookie and a browser retry look identical from the server.

`SameSite=Strict` means the API has to be served same-site as the frontend, behind a proxy
if it is not already, or the browser will not send the cookie at all.

`JWT_SECRET` is required and the process will not start without it. Copy it out of
`backend/.env.example` and generate a real value with `openssl rand -base64 48`.

Failures all look like `{"error":{"code":"...","message":"..."}}`. Codes so far:
`VALIDATION_FAILED`, `INVALID_CREDENTIALS`, `ACCOUNT_INACTIVE`, `INVALID_REFRESH_TOKEN`,
`INTERNAL_ERROR`.

Logout, self-registration and the role-permission matrix are HMS-40 and HMS-39, not here
yet.

### Formatting and linting

[Biome](https://biomejs.dev/) handles both, for both packages, from one config at the
repository root. Install it once at the root and run it from there.

```bash
bun install          # in the repo root, alongside the per-package installs
bun run check        # format + lint, reports only
bun run check:fix    # same, but writes the fixes
```

| Script              | What it does                              |
| ------------------- | ----------------------------------------- |
| `bun run check`     | Format and lint the whole repo, no writes |
| `bun run check:fix` | Apply every safe fix                      |
| `bun run format`    | Formatting only                           |
| `bun run lint`      | Linting only                              |

House style is 4-space indent, 100-column lines, double quotes, semicolons, trailing
commas. Imports are sorted automatically. Markdown is excluded, and so are `build/`,
`dist/`, `.react-router/`, `src/generated/` and SVG assets.

### Docker

`frontend/Dockerfile` ships with the React Router template and expects npm with a
`package-lock.json`, which this repository does not have. It will not build until it is
reworked for Bun. Tracked separately; do not treat it as working.

## Stack

Current, as scaffolded:

| Layer     | Choice                                             |
| --------- | -------------------------------------------------- |
| Language  | TypeScript 5.9                                     |
| Frontend  | React 19 + React Router 8 (framework mode, SSR on) |
| Build     | Vite 8                                             |
| Styling   | Tailwind CSS 4                                     |
| Backend   | Express 5 on Node, ESM, compiled with `tsc`        |
| ORM       | Prisma 7 with the `pg` driver adapter              |
| Database  | PostgreSQL                                         |
| Contracts | Zod 4 in `@hms/shared`                             |
| Tooling   | Biome 2 for format and lint, Bun workspaces        |
| Runtime   | Bun (dev), Node 24 (container)                     |
| Auth      | JWT access + refresh, Argon2id hashing             |

Planned for the backend, per Section 7 of the report:

| Layer   | Choice                                 |
| ------- | -------------------------------------- |
| Testing | Vitest + Supertest                     |
| Test DB | SQLite through a second Prisma adapter |

> The report specifies a React 18 SPA. The scaffold is React 19 with server-side
> rendering enabled, which is a different architecture. Section 7 needs updating, or SSR
> needs turning off, before the design baseline at M2.

## Conventions

Full detail is in Section 9 of the report. The short version:

**UI** follows [DESIGN.md](DESIGN.md). Tokens live in `frontend/app/app.css`, Tailwind's stock
palette is switched off, and no component hardcodes a colour. Light is the default theme and
dark is opt-in through the toggle, set on `<html>` before first paint. Every semantic token
covers both, so `dark:` variants are never needed.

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
