# Hospital Management System — Interaction Diagrams

This folder contains **9 UML interaction (sequence) diagrams** for the HMS project. Each diagram is provided as editable PlantUML source (`.puml`). The diagrams use the project charter, the repository's existing use-case diagrams and class diagram, the PostgreSQL schema, and the HMS end-to-end verification checklist.

## Contents

| File | Interaction covered | Main requirements / areas |
|---|---|---|
| `01_authentication_and_patient_registration.puml` | Patient self-registration, login, password hashing, token creation | AUTH, PAT, security |
| `02_appointment_booking_and_rescheduling.puml` | Slot lookup, patient/receptionist booking, rescheduling, race-condition handling | APT, NFR-7, NTF, AUD |
| `03_consultation_prescription_and_history.puml` | Doctor opens assigned appointment, reads history, records consultation and prescription; patient reads own prescription | CON, NFR-3, AUD |
| `04_laboratory_order_and_result_verification.puml` | Doctor orders tests; Admin/Core or Lab Technician enters and verifies results; patient reads verified report | LAB, NFR-3, AUD, NTF |
| `05_invoice_generation_and_payment.puml` | Invoice and line-item creation, partial/full payment, patient invoice access | BIL, AUD |
| `06_ward_bed_admission_and_discharge.puml` | Occupancy lookup, admission, concurrency rejection, discharge | WRD, NFR-7, AUD |
| `07_role_access_control_and_patient_privacy.puml` | Server-side RBAC, direct URL/API access, IDOR and cross-patient access rejection | AUTH, NFR-2, NFR-3 |
| `08_audit_log_creation_viewing_and_immutability.puml` | Audit event creation, Admin filtering, immutable audit records | AUD, NFR-10 |
| `09_notifications_and_failure_handling.puml` | In-app notifications, email confirmation, failure isolation | NTF, AUD |

## How to render

### Option 1 — PlantUML online

1. Open <https://www.plantuml.com/plantuml/uml/> or a PlantUML editor.
2. Copy the contents of any `.puml` file.
3. Paste the source and render the sequence diagram.

### Option 2 — VS Code

1. Install a PlantUML extension.
2. Install Graphviz if your extension requires it.
3. Open a `.puml` file and use the extension's preview command.

### Option 3 — PlantUML command line

With Java and PlantUML installed, run from this folder:

```bash
plantuml -tpng *.puml
```

To generate SVG files instead:

```bash
plantuml -tsvg *.puml
```

## Modelling conventions and scope notes

- These are **design-level interaction diagrams**, not runtime traces captured from a live deployment. Lifelines represent the logical UI, API/router, authorization, service, database and supporting components.
- The five Core roles in the charter are Guest, Patient, Doctor, Receptionist and Admin. Lab Technician, Pharmacist and Super Admin are additional roles. The lab diagram explicitly notes that Admin handles result entry/verification in Core; Lab Technician is an additional role.
- The diagrams use the schema's actual entity names, including `users`, `patients`, `doctors`, `appointments`, `consultations`, `prescriptions`, `lab_orders`, `lab_order_items`, `wards`, `beds`, `admissions`, `invoices`, `invoice_line_items`, `payments`, `notifications` and `audit_logs`.
- The active appointment index enforces uniqueness on `(doctor_id, starts_at)` for non-cancelled appointments. It does **not** by itself detect every overlapping time interval; the application must validate interval overlap separately.
- The active-bed index enforces one active admission per bed with `discharged_at IS NULL`. Historical admissions remain allowed.
- Invoice line `source_type` / `source_id` is modelled as a polymorphic association, not as a direct foreign key to every source table.
- A notification/email failure must not undo the originating committed appointment operation.
- The security diagram treats UI hiding as presentation only. Authorization must be enforced server-side, including for direct API requests and manipulated record IDs.
- The audit trigger rejects ordinary UPDATE/DELETE operations on audit rows. Database superusers with schema privileges remain outside that trigger's protection boundary.

## Suggested viva explanation

An interaction diagram shows **how actors and system components communicate over time** to complete one use case. Read each diagram from top to bottom: the actor initiates a request, the UI forwards it to the API, authorization is checked, a service performs business validation and database operations, and the result is returned. `alt` blocks show alternative outcomes (for example, access denied or a concurrent booking conflict); `loop` blocks show repeated work (for example, inserting each prescription or lab item).

## Traceability

The diagrams are aligned with the project charter's Core modules and NFRs, particularly NFR-2 (server-side access control), NFR-3 (clinical privacy and audited reads), NFR-7 (transactional scarce-resource allocation), and NFR-10 (append-only audit log). They also reflect the repository's `docs/uml/use_case_diagrams/`, `docs/uml/class_diagram.md`, `docs/verification-checklist.md`, and database schema.
