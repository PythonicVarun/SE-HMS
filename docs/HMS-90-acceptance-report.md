# HMS-90 Core Release Acceptance Report

**Jira:** HMS-90  
**Epic:** HMS-88  
**Owner:** Shravan Shetty  
**Test date:** 2026-11-11  
**Data policy:** Synthetic test data only

## Result

**NOT ACCEPTED — infrastructure blockers remain.**

Automated unit, router, service, frontend, and authorization tests passed. Three PostgreSQL
integration tests remain blocked because the configured local PostgreSQL instance is unavailable.
Browser-level theme and responsive checks were not verified because no browser test harness is
configured in this repository.

## Automated test evidence

| Suite | Result | Evidence |
| --- | --- | --- |
| Frontend | **50 passed, 0 failed** | `bun test frontend/app` |
| Backend source tests | **230 passed, 3 failed** | `bun run --filter backend test` with command-level synthetic runtime overrides |
| Shared | Included by root workspace test command | `bun test` |
| Backend service coverage | **80.83% (3432/4246 lines)** | `backend/coverage/lcov.info`, coverage gate |
| Typecheck | **Passed** | `bun run typecheck` |
| Diff whitespace | **Passed** | `git diff --check` |
| Repository Biome check | **Blocked** | Existing repository-wide formatting violations |

The backend test script now excludes generated `backend/dist` tests. Before this correction, Bun
discovered both source and compiled tests, producing duplicate failures and a stale
`canManageDoctor` export error.

## FR/NFR traceability matrix

| Requirement | Workflow / acceptance scenario | Automated evidence | Status |
| --- | --- | --- | --- |
| FR-AUTH | Login, invalid credentials, logout, expiry, protected routes | `frontend/app/components/auth.test.tsx`, backend auth tests | PASS |
| FR-PAT | Registration validation and patient data isolation | `frontend/app/forms.test.ts`, dashboard and patient tests | PASS |
| FR-APT | Booking validation, slot availability, cancellation/rescheduling, overlap, concurrency | `frontend/app/routes/book-appointment.test.ts`, backend appointment tests | PASS / integration blocked |
| FR-DOC | Doctor schedule ownership and management validation | Dashboard, forms, scheduling tests | PASS |
| FR-CON | Consultation validation, prescriptions, clinical access restrictions | Forms, access-control, consultation service/router tests | PASS |
| FR-LAB | Lab catalogue, order/result lifecycle, verified-result visibility | Backend lab-order/lab-test tests and dashboard tests | PASS |
| FR-BIL | Payment validation, invoice and charge service/router behavior | `frontend/app/forms.test.ts`, backend billing tests | PASS |
| FR-WRD | Receptionist check-in, admissions, discharge and bed constraints | Backend ward router/service/schema tests | PASS / PostgreSQL integration blocked |
| FR-AUD | Audit creation and immutability | Backend audit tests | PASS / PostgreSQL immutability blocked |
| NFR-1 | List endpoint performance on 5,000 patients and 20,000 appointments | `docs/performance-report-2026-11-05.md` from HMS-86 | PASS |
| NFR-8 | Synthetic demo seed and service coverage gate | HMS-87 seed/coverage evidence; 80.83% measured | PASS |

## Workflow results

| Workflow | Result | Notes |
| --- | --- | --- |
| Authentication and patient registration | PASS | Frontend and backend validation/access tests pass |
| Appointment booking, cancellation and rescheduling | PASS* | Unit/API coverage passes; PostgreSQL concurrency retest blocked |
| Receptionist check-in and admissions | PASS* | Router/service tests pass; database-backed immutability/integration checks blocked |
| Doctor consultations and prescriptions | PASS | Service/router/access tests pass |
| Lab processing | PASS | Catalogue, result, verification, and visibility tests pass |
| Billing and payments | PASS | Router/service and frontend validation tests pass |
| Role-based restrictions | PASS | Protected-route, API, and ownership tests pass |
| Light/dark themes | PASS for markup/helpers; **NOT VERIFIED** in browser | Theme persistence/init helper tests pass |
| Responsive 360px/tablet/desktop | **NOT VERIFIED** in browser | Responsive class contracts tested; no viewport automation configured |

## Unresolved failures

1. `HMS-58 integration (PostgreSQL)` — database-backed appointment integration test.
2. `audit log append-only PostgreSQL protection > rejects audit row updates`.
3. `audit log append-only PostgreSQL protection > rejects audit row deletes`.

### Reproduction

Run with the documented command-level overrides and a disposable PostgreSQL instance:

```powershell
$env:DATABASE_URL = "postgresql://localhost:5432/hms"
$env:REDIS_URL = "redis://localhost:6379"
$env:JWT_SECRET = "synthetic-test-secret"
$env:APPOINTMENT_BOOKING_HORIZON_DAYS = "90"
$env:APPOINTMENT_CANCELLATION_CUTOFF_HOURS = "24"
bun run --filter backend test
```

The current environment has no reachable local PostgreSQL/Redis service. The failures are
therefore infrastructure/configuration blockers, not evidence of a newly introduced application
regression. The tests remain enabled.

## Manual checks

The following are **NOT VERIFIED**:

- Browser screenshots for authenticated workflows.
- Theme persistence after a real browser reload.
- Incorrect-theme flash prevention during a real first paint.
- Measured layouts at 360px, tablet, and desktop viewport widths.
- Cross-environment comparison against the deployed demo.
- Real-account acceptance flows for receptionist, doctor, lab, and billing roles.

## Reused prior evidence

- HMS-86: [NFR-1 performance report](./performance-report-2026-11-05.md).
- HMS-87: synthetic NFR-8 seed and service coverage gate in Git history (`e483dbc`).

