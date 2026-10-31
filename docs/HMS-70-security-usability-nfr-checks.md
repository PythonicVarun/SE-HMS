# HMS-70 Security, Usability and NFR Checks

## Baseline

- Branch: `feat/HMS-70-ward-bed-schema-constraint`
- Update: `origin/main` fast-forwarded into the branch on 31 October 2026
- Worktree: clean before implementation; no merge or rebase was in progress
- Requirements baseline: Project Charter, Section 6 and the FR sections referenced below

## Security checks

Backend authorization remains enforced before route handlers through the authentication and
permission middleware. Patient-directory queries scope `PATIENT` requests to the authenticated
user's patient row and `DOCTOR` requests to appointments assigned to that doctor, so changing a
patient identifier cannot broaden access. Clinical consultation and lab-result services also
verify the treating doctor or patient relationship.

Successful clinical reads and writes now create audit events for:

- consultation detail and history reads;
- prescription creation, consultation amendments and lab-order creation;
- verified lab-result reads, sample collection, result entry and result verification.

Existing patient-profile reads and consultation open/complete operations already record audit
events. API errors continue to use the flat public error contract; unexpected errors are logged
server-side and return `INTERNAL_ERROR` without stack traces, credentials or token values.

## Performance and list requirements

The Charter target is 95% of API responses below 500 ms, with no list endpoint above 1 second,
using 5,000 patients and 20,000 appointments. This checkout has no seed script and no configured
database connection available to run that required timed test, so no performance number is
reported as measured. Patient and Admin doctor list routes implement search, filtering, sorting,
pagination and total counts. The public doctor directory and 5,000-record seed remain gaps for a
future verification task.

Relevant existing indexes include patient MRN, appointment patient/doctor/start time, audit
entity, and audit actor/time indexes. Query plans should be captured after the Charter seed is
available before adding further indexes.

## Usability, accessibility and privacy checks

The existing UI uses semantic theme tokens and the persisted theme initialization script. Focus
styles are defined globally and theme controls have accessible labels. Forms use native labelled
controls and the layout uses responsive utility classes. Automated browser checks at 360 px and
manual light/dark theme checks were not runnable in this environment; they remain explicit
verification gaps.

Repository fixtures and test records use synthetic values. No production patient export or
credential was added by this work. Clinical screens display recorded medical data and do not add
diagnostic or treatment recommendations or automated medical-decision claims.

## Validation

| Check | Result |
| --- | --- |
| `bun run typecheck` | Pass |
| `bun run --filter backend typecheck` | Pass |
| Consultation router authorization/audit test | Pass: 12 tests |
| `bun run check` | Existing repository formatting failures, including merged files |
| Full backend suite | Blocked by unavailable Redis/database runtime in the local environment |
| Charter performance run | Not run: required seed/database is unavailable |
| Browser accessibility/theme/mobile run | Not run: browser test environment is unavailable |
