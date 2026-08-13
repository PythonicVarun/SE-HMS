
# Hospital Management System — ER Diagram

```mermaid
erDiagram

    USER {
        Int id PK
        String email UK
        String passwordHash
        Role role
        String status
        DateTime createdAt
    }

    PATIENT {
        Int id PK
        Int userId FK
        String mrn UK
        String name
        DateTime dateOfBirth
        String gender
        String bloodGroup
        String phone
        String address
        String emergencyContact
        String allergies
        String chronicConditions
        DateTime deletedAt
    }

    DOCTOR {
        Int id PK
        Int userId FK
        Int specialisationId FK
        String qualification
        String registrationNo UK
        Int yearsExperience
        BigInt consultationFee
        String bio
        String status
    }

    SPECIALISATION {
        Int id PK
        String name UK
        String department
    }

    DOCTOR_AVAILABILITY {
        Int id PK
        Int doctorId FK
        String dayOfWeek
        DateTime startTime
        DateTime endTime
        Int slotDurationMin
        DateTime validFrom
        DateTime validTo
    }

    DOCTOR_LEAVE {
        Int id PK
        Int doctorId FK
        DateTime startDate
        DateTime endDate
        String reason
    }

    APPOINTMENT {
        Int id PK
        Int patientId FK
        Int doctorId FK
        DateTime startsAt
        DateTime endsAt
        AppointmentStatus status
        String reason
        Int bookedByUserId FK
        DateTime cancelledAt
        String cancellationReason
        Int rescheduledFromId FK
    }

    CONSULTATION {
        Int id PK
        Int appointmentId FK
        String chiefComplaint
        String findings
        String diagnosis
        String advice
        DateTime followUpDate
        DateTime completedAt
    }

    CONSULTATION_AMENDMENT {
        Int id PK
        Int consultationId FK
        Int authorUserId FK
        String text
        DateTime createdAt
    }

    PRESCRIPTION {
        Int id PK
        Int consultationId FK
        DateTime issuedAt
    }

    PRESCRIPTION_ITEM {
        Int id PK
        Int prescriptionId FK
        String drugName
        String strength
        String dose
        String frequency
        Int durationDays
        String instructions
    }

    LAB_TEST {
        Int id PK
        String code UK
        String name
        String sampleType
        BigInt priceMinor
        String referenceRange
    }

    LAB_ORDER {
        Int id PK
        Int consultationId FK
        Int patientId FK
        Int orderedByDoctorId FK
        LabOrderStatus status
        DateTime orderedAt
    }

    LAB_ORDER_ITEM {
        Int id PK
        Int labOrderId FK
        Int labTestId FK
        String value
        String unit
        Boolean abnormalFlag
        String reportFileUrl
        Int verifiedByUserId FK
        DateTime verifiedAt
    }

    WARD {
        Int id PK
        String name
        String type
        Int floor
    }

    BED {
        Int id PK
        Int wardId FK
        String number
        BedStatus status
        BigInt dailyChargeMinor
    }

    ADMISSION {
        Int id PK
        Int patientId FK
        Int bedId FK
        Int attendingDoctorId FK
        DateTime admittedAt
        DateTime dischargedAt
        String dischargeSummary
    }

    INVOICE {
        Int id PK
        Int patientId FK
        String number UK
        InvoiceStatus status
        BigInt totalMinor
        DateTime issuedAt
    }

    INVOICE_LINE_ITEM {
        Int id PK
        Int invoiceId FK
        String sourceType
        Int sourceId
        String description
        Int quantity
        BigInt unitPriceMinor
        BigInt amountMinor
    }

    PAYMENT {
        Int id PK
        Int invoiceId FK
        BigInt amountMinor
        PaymentMethod method
        String reference
        Int receivedByUserId FK
        DateTime receivedAt
    }

    NOTIFICATION {
        Int id PK
        Int userId FK
        String type
        String title
        String body
        DateTime readAt
        DateTime createdAt
    }

    AUDIT_LOG {
        Int id PK
        Int actorUserId FK
        String action
        String entityType
        Int entityId
        String beforeJson
        String afterJson
        String ipAddress
        DateTime createdAt
    }


    %% USER / PROFILE

    USER ||--o| PATIENT : "has"
    USER ||--o| DOCTOR : "has"


    %% DOCTOR

    SPECIALISATION ||--|{ DOCTOR : "has"
    DOCTOR ||--|{ DOCTOR_AVAILABILITY : "defines"
    DOCTOR ||--|{ DOCTOR_LEAVE : "has"


    %% APPOINTMENTS

    PATIENT ||--|{ APPOINTMENT : "has"
    DOCTOR ||--|{ APPOINTMENT : "has"
    USER ||--|{ APPOINTMENT : "books"

    APPOINTMENT ||--o| CONSULTATION : "has"

    APPOINTMENT ||--o{ APPOINTMENT : "rescheduled_from"


    %% CONSULTATION / PRESCRIPTION

    CONSULTATION ||--o| PRESCRIPTION : "has"
    PRESCRIPTION ||--|{ PRESCRIPTION_ITEM : "contains"

    CONSULTATION ||--|{ CONSULTATION_AMENDMENT : "has"
    USER ||--|{ CONSULTATION_AMENDMENT : "authors"


    %% LABORATORY

    CONSULTATION ||--|{ LAB_ORDER : "creates"
    PATIENT ||--|{ LAB_ORDER : "has"
    DOCTOR ||--|{ LAB_ORDER : "orders"

    LAB_ORDER ||--|{ LAB_ORDER_ITEM : "contains"
    LAB_TEST ||--|{ LAB_ORDER_ITEM : "references"
    USER ||--o{ LAB_ORDER_ITEM : "verifies"


    %% WARDS / ADMISSIONS

    WARD ||--|{ BED : "contains"

    BED ||--|{ ADMISSION : "has"
    PATIENT ||--|{ ADMISSION : "has"
    DOCTOR ||--|{ ADMISSION : "attends"


    %% BILLING

    PATIENT ||--|{ INVOICE : "has"
    INVOICE ||--|{ INVOICE_LINE_ITEM : "contains"
    INVOICE ||--|{ PAYMENT : "has"

    USER ||--|{ PAYMENT : "records"


    %% NOTIFICATIONS / AUDIT

    USER ||--|{ NOTIFICATION : "receives"
    USER ||--|{ AUDIT_LOG : "creates"
```

## Database Constraints

### Unique constraints

- `Patient.mrn` is UNIQUE.
- `User.email` is UNIQUE and case-insensitive.
- `Doctor.registrationNo` is UNIQUE.
- `Specialisation.name` is UNIQUE.
- `LabTest.code` is UNIQUE.
- `Invoice.number` is UNIQUE.
- `Consultation.appointmentId` is UNIQUE.
- `Prescription.consultationId` is UNIQUE.

### FR-APT-4 — Appointment Slot Exclusivity

```text
PARTIAL UNIQUE INDEX

Appointment(doctorId, startsAt)
WHERE status != CANCELLED
```

This guarantees that two non-cancelled appointments cannot occupy the same doctor's slot.

### FR-WRD-3 — Active Bed Exclusivity

```text
PARTIAL UNIQUE INDEX

Admission(bedId)
WHERE dischargedAt IS NULL
```

This guarantees that a bed can have at most one active admission.

### Other Database Rules

- Clinical and patient records use `deletedAt` for soft deletion.
- Foreign keys use explicit `ON DELETE` behaviour.
- Clinical references use `RESTRICT`; cascading deletion is not used.
- Monetary values are stored as 64-bit integer minor units.
- Floating-point types are not used for monetary values.

## Enumerations

```text
Role
    PATIENT
    DOCTOR
    RECEPTIONIST
    ADMIN

AppointmentStatus
    BOOKED
    CHECKED_IN
    IN_CONSULTATION
    COMPLETED
    CANCELLED
    NO_SHOW

LabOrderStatus
    ORDERED
    SAMPLE_COLLECTED
    RESULT_ENTERED
    VERIFIED

InvoiceStatus
    DRAFT
    ISSUED
    PARTIALLY_PAID
    PAID
    CANCELLED

BedStatus
    AVAILABLE
    OCCUPIED
    MAINTENANCE

PaymentMethod
    CASH
    CARD
    UPI
```
