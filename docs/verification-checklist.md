# HMS end-to-end verification checklist

Use synthetic data only. For each item, mark **Pass**, **Fail**, or **Not checked** and capture a screenshot, record ID, or sanitized response as evidence. Run the checklist against the deployed demo and a local instance where possible.

## Setup and release

- [ ] Start the application using the documented setup; frontend and API become available.
- [ ] Database migrations apply cleanly and the demo seed can be loaded.
- [ ] Health check succeeds; invalid or unavailable database state is surfaced clearly.
- [ ] `bun run check` and `bun run typecheck` pass from repository root.
- [ ] Verify the same primary workflow against local and deployed environments.

## Guest and authentication

- [ ] Guest can view public home, statistics, doctor directory, and doctor profiles.
- [ ] Guest cannot access dashboards, patient data, or protected API endpoints.
- [ ] Patient registration creates only a Patient account and corresponding patient record.
- [ ] All roles use the same login page and land on the correct role dashboard.
- [ ] Invalid login does not reveal whether an email/account exists.
- [ ] After five failed attempts within 15 minutes, further login attempts are blocked as specified.
- [ ] Password policy rejects passwords shorter than 10 characters and known compromised passwords.
- [ ] Forgot/reset password flow works; reset token is single-use and expired tokens fail.
- [ ] Logout revokes the refresh session; protected actions then require authentication.
- [ ] Suspended account cannot sign in; Admin can create, suspend, and reactivate staff accounts.

## Patient and doctor management

- [ ] Receptionist registers a walk-in patient; a unique readable MRN is assigned.
- [ ] Patient self-registration creates the same required patient record.
- [ ] Patient list search works by MRN, name, and phone; filters and pagination work.
- [ ] Patient can edit permitted contact details but cannot change MRN/date of birth.
- [ ] Patient profile shows permitted demographics and appointment/clinical history.
- [ ] Doctor profile is linked to a Doctor login; duplicate registration number is rejected.
- [ ] Doctor can update their own biography and weekly availability, but not another doctor's.
- [ ] Admin can search/filter doctors and manage catalogue items permitted by their role.
- [ ] Doctor leave blocks the affected dates from available slots.

## Appointments

- [ ] Patient books for self; Receptionist can book for a patient.
- [ ] Available slots reflect weekly schedule, leave, and existing active appointments.
- [ ] Past slots and slots beyond the configured booking horizon cannot be booked.
- [ ] Two simultaneous attempts for the same slot result in exactly one booking.
- [ ] A patient cannot create overlapping active appointments.
- [ ] Patient and Receptionist can reschedule/cancel within configured rules; history/link is retained.
- [ ] Cancellation outside the allowed cutoff is rejected with a clear message.
- [ ] Doctor sees only their own day/week schedule.
- [ ] Appointment transitions follow the supported lifecycle, including check-in, completion, cancellation, and no-show where available.

## Consultation and prescription

- [ ] Doctor starts a consultation only from an eligible appointment.
- [ ] Consultation records complaint, examination, diagnosis, and notes against the right patient and appointment.
- [ ] Doctor can see that patient's relevant history while consulting.
- [ ] Doctor creates a prescription with one or more items and required medicine instructions.
- [ ] Completing consultation updates appointment status and prevents unauthorized edits.
- [ ] Patient and assigned doctor can read clinical records; Receptionist/Admin cannot.
- [ ] Patient can access their own prescription; another patient cannot.
- [ ] Verify prescription PDF download if implemented; otherwise record as a gap to reconcile with charter FR-CON-7.

## Laboratory

- [ ] Admin creates/updates lab catalogue entries, reference ranges, and prices.
- [ ] Doctor orders catalogue tests from a consultation; unrelated users cannot create orders.
- [ ] Order progresses through ordered, sample-collected, and result-entered/verified states.
- [ ] Result captures value, unit, reference range, and abnormal flag correctly.
- [ ] Unverified result is not visible to the patient; verified report is visible to patient and ordering doctor.
- [ ] Lab charge appears once on the correct encounter invoice.

## Billing

- [ ] Invoice is associated with the correct patient encounter and contains applicable charges.
- [ ] Receptionist can record full and partial payments; patient/Admin can read invoices per role.
- [ ] Outstanding amount and invoice status update correctly after each payment.
- [ ] Currency calculations use integer minor units; test fractional amounts and boundary values.
- [ ] Issued invoice cannot be silently edited; correction behavior follows the implemented policy.
- [ ] Verify invoice PDF download if implemented; otherwise record as a gap to reconcile with charter FR-BIL-4.

## Wards and admissions

- [ ] Admin manages wards and beds; occupancy view shows free and occupied beds by ward.
- [ ] Doctor or Receptionist admits a patient only to a free bed.
- [ ] Concurrent admissions cannot place two active patients in one bed.
- [ ] Discharge records discharge time and makes the bed available again.
- [ ] Role restrictions on admission, discharge, and ward inventory are enforced by the API.

## Notifications and audit

- [ ] In-app notifications are scoped to the signed-in user; read/unread state updates correctly.
- [ ] Appointment confirmation, cancellation, and reschedule emails behave as configured.
- [ ] Notification delivery failure is logged and does not undo the underlying appointment action.
- [ ] Verify 24-hour reminder only if P2 reminder functionality was implemented.
- [ ] Create/update/delete of clinical and financial records produces audit entries.
- [ ] Reads of medical records/prescriptions are audited.
- [ ] Admin can filter audit entries by actor, entity type, and date/action as implemented.
- [ ] No role can update or delete audit entries; verify through API as well as UI.

## Security, usability, and non-functional checks

- [ ] For every role, try direct URL and direct API access to a resource outside its permissions; access is denied server-side.
- [ ] Patient A cannot read or mutate Patient B's records by changing an ID in the URL/request.
- [ ] Sensitive clinical reads/writes are audited; errors do not expose secrets or stack traces.
- [ ] Lists support the charter's required search/filter/pagination behavior.
- [ ] With the charter seed dataset (5,000 records), measure the required list/search response time and record environment/results.
- [ ] Verify both light and dark themes and narrow viewport layout; keyboard focus remains visible and forms are usable without a mouse.
- [ ] Verify no real patient information appears in seed data, fixtures, screenshots, or demo accounts.
- [ ] Confirm the application is a record-keeping tool and does not present clinical advice or automated medical decisions.

## Results log

| Date / environment | Checklist section or item | Result | Evidence / issue |
| --- | --- | --- | --- |
|  |  |  |  |

## Charter follow-ups to resolve during verification

- Confirm receptionist/admin UI coverage for account management, lab catalogue, and billing.
- Confirm prescription and invoice PDF requirements (FR-CON-7 and FR-BIL-4).
- Confirm appointment lifecycle, including no-show and atomic rescheduling.
- Confirm the 5,000-record seed and performance threshold from the charter's NFR section.
- Treat P2 features as optional unless the team committed to them separately.
