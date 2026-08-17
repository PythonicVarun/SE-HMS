
```mermaid
erDiagram

    USER {
        Int id PK
        String email UK
        String passwordHash
        Role role
        String status
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    SPECIALISATION {
        Int id PK
        String name UK
        String department
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    DOCTOR_LEAVE {
        Int id PK
        Int doctorId FK
        DateTime startDate
        DateTime endDate
        String reason
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    CONSULTATION_AMENDMENT {
        Int id PK
        Int consultationId FK
        Int authorUserId FK
        String text
        DateTime createdAt
        DateTime updatedAt
    }

    PRESCRIPTION {
        Int id PK
        Int consultationId FK
        DateTime issuedAt
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    LAB_TEST {
        Int id PK
        String code UK
        String name
        String sampleType
        BigInt priceMinor
        String referenceRange
        DateTime createdAt
        DateTime updatedAt
    }

    LAB_ORDER {
        Int id PK
        Int consultationId FK
        Int patientId FK
        Int orderedByDoctorId FK
        LabOrderStatus status
        DateTime orderedAt
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    WARD {
        Int id PK
        String name
        String type
        Int floor
        DateTime createdAt
        DateTime updatedAt
    }

    BED {
        Int id PK
        Int wardId FK
        String number
        BedStatus status
        BigInt dailyChargeMinor
        DateTime createdAt
        DateTime updatedAt
    }

    ADMISSION {
        Int id PK
        Int patientId FK
        Int bedId FK
        Int attendingDoctorId FK
        DateTime admittedAt
        DateTime dischargedAt
        String dischargeSummary
        DateTime createdAt
        DateTime updatedAt
    }

    INVOICE {
        Int id PK
        Int patientId FK
        String number UK
        InvoiceStatus status
        BigInt totalMinor
        DateTime issuedAt
        DateTime createdAt
        DateTime updatedAt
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
        DateTime createdAt
        DateTime updatedAt
    }

    PAYMENT {
        Int id PK
        Int invoiceId FK
        BigInt amountMinor
        PaymentMethod method
        String reference
        Int receivedByUserId FK
        DateTime receivedAt
        DateTime createdAt
        DateTime updatedAt
    }

    NOTIFICATION {
        Int id PK
        Int userId FK
        String type
        String title
        String body
        DateTime readAt
        DateTime createdAt
        DateTime updatedAt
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
        DateTime updatedAt
    }


    USER ||--o| PATIENT : "has"
    USER ||--o| DOCTOR : "has"

    SPECIALISATION ||--|{ DOCTOR : "has"

    DOCTOR ||--|{ DOCTOR_AVAILABILITY : "defines"
    DOCTOR ||--|{ DOCTOR_LEAVE : "has"

    PATIENT ||--|{ APPOINTMENT : "has"
    DOCTOR ||--|{ APPOINTMENT : "has"
    USER ||--|{ APPOINTMENT : "books"

    APPOINTMENT ||--o| CONSULTATION : "has"
    APPOINTMENT ||--o{ APPOINTMENT : "rescheduled_from"

    CONSULTATION ||--o| PRESCRIPTION : "has"
    PRESCRIPTION ||--|{ PRESCRIPTION_ITEM : "contains"

    CONSULTATION ||--|{ CONSULTATION_AMENDMENT : "has"
    USER ||--|{ CONSULTATION_AMENDMENT : "authors"

    CONSULTATION ||--|{ LAB_ORDER : "creates"
    PATIENT ||--|{ LAB_ORDER : "has"
    DOCTOR ||--|{ LAB_ORDER : "orders"

    LAB_ORDER ||--|{ LAB_ORDER_ITEM : "contains"
    LAB_TEST ||--|{ LAB_ORDER_ITEM : "references"
    USER ||--o{ LAB_ORDER_ITEM : "verifies"

    WARD ||--|{ BED : "contains"

    BED ||--|{ ADMISSION : "has"
    PATIENT ||--|{ ADMISSION : "has"
    DOCTOR ||--|{ ADMISSION : "attends"

    PATIENT ||--|{ INVOICE : "has"
    INVOICE ||--|{ INVOICE_LINE_ITEM : "contains"
    INVOICE ||--|{ PAYMENT : "has"
    USER ||--|{ PAYMENT : "records"

    USER ||--|{ NOTIFICATION : "receives"
    USER ||--|{ AUDIT_LOG : "creates"
```
