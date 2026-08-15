-- ============================================================
-- HOSPITAL MANAGEMENT SYSTEM
-- PostgreSQL DATABASE SCHEMA
-- ============================================================

-- List of tables
-- 1.  departments
-- 2.  users
-- 3.  refresh_tokens
-- 4.  password_reset_tokens
-- 5.  patients
-- 6.  admins
-- 7.  specialisations
-- 8.  doctors
-- 9.  doctor_availability
-- 10. doctor_leave
-- 11. appointments
-- 12. consultations
-- 13. consultation_amendments
-- 14. medicines
-- 15. medicine_inventory
-- 16. prescriptions
-- 17. prescription_items
-- 18. lab_tests
-- 19. lab_orders
-- 20. lab_order_items
-- 21. wards
-- 22. beds
-- 23. admissions
-- 24. invoices
-- 25. invoice_line_items
-- 26. payments
-- 27. notifications
-- 28. audit_logs

-- ============================================================
-- ENUM TYPES
-- ============================================================

CREATE TYPE user_role AS ENUM (
    'PATIENT',
    'DOCTOR',
    'RECEPTIONIST',
    'ADMIN',
    'LAB_TECHNICIAN',
    'PHARMACIST',
    'SUPER_ADMIN'
);

CREATE TYPE user_status AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED'
);

CREATE TYPE gender AS ENUM (
    'MALE',
    'FEMALE',
    'NON_BINARY',
    'OTHER',
    'PREFER_NOT_TO_SAY'
);

CREATE TYPE blood_group AS ENUM (
    'A_POSITIVE',
    'A_NEGATIVE',
    'B_POSITIVE',
    'B_NEGATIVE',
    'AB_POSITIVE',
    'AB_NEGATIVE',
    'O_POSITIVE',
    'O_NEGATIVE'
);

CREATE TYPE doctor_status AS ENUM (
    'ACTIVE',
    'ON_LEAVE',
    'INACTIVE',
    'RETIRED'
);

CREATE TYPE appointment_status AS ENUM (
    'BOOKED',
    'CHECKED_IN',
    'IN_CONSULTATION',
    'COMPLETED',
    'CANCELLED',
    'NO_SHOW'
);

CREATE TYPE lab_order_status AS ENUM (
    'ORDERED',
    'SAMPLE_COLLECTED',
    'RESULT_ENTERED',
    'VERIFIED'
);

CREATE TYPE invoice_status AS ENUM (
    'DRAFT',
    'ISSUED',
    'PARTIALLY_PAID',
    'PAID',
    'CANCELLED'
);

CREATE TYPE bed_status AS ENUM (
    'AVAILABLE',
    'OCCUPIED',
    'MAINTENANCE'
);

CREATE TYPE payment_method AS ENUM (
    'CASH',
    'CARD',
    'UPI'
);


-- ============================================================
-- 1. DEPARTMENT
-- ============================================================

CREATE TABLE departments (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE,
    description     TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ============================================================
-- 2. USER
-- ============================================================

CREATE TABLE users (
    id                      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name                    TEXT NOT NULL,
    email                   TEXT NOT NULL,
    password_hash           TEXT NOT NULL,

    role                    user_role NOT NULL,
    status                  user_status NOT NULL DEFAULT 'ACTIVE',

    failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
    locked_until            TIMESTAMPTZ,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_failed_login_attempts
        CHECK (failed_login_attempts >= 0)
);


CREATE UNIQUE INDEX uq_users_email_ci
ON users (LOWER(email));

-- ============================================================
-- 3. refresh_tokens
-- ============================================================
CREATE TABLE refresh_tokens (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id         INTEGER NOT NULL,

    token_hash      TEXT NOT NULL UNIQUE,

    expires_at      TIMESTAMPTZ NOT NULL,

    revoked_at      TIMESTAMPTZ,

    replaced_by_id  INTEGER,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_refresh_token_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_refresh_token_replacement
        FOREIGN KEY (replaced_by_id)
        REFERENCES refresh_tokens(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_refresh_token_expiry
        CHECK (expires_at > created_at)
);

-- ============================================================
--  4. password_reset_tokens
-- ============================================================
CREATE TABLE password_reset_tokens (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id         INTEGER NOT NULL,

    token_hash      TEXT NOT NULL UNIQUE,

    expires_at      TIMESTAMPTZ NOT NULL,

    used_at         TIMESTAMPTZ,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_password_reset_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_password_reset_expiry
        CHECK (expires_at > created_at)
);

-- ============================================================
-- 5. PATIENT
-- ============================================================

CREATE TABLE patients (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id             INTEGER UNIQUE,

    mrn                 TEXT NOT NULL UNIQUE,
    name                TEXT NOT NULL,
    date_of_birth       DATE NOT NULL,

    gender              gender NOT NULL,
    blood_group         blood_group,

    phone               TEXT,
    address             TEXT,
    emergency_contact   TEXT,

    allergies           TEXT,
    chronic_conditions  TEXT,

    deleted_at          TIMESTAMPTZ,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_patient_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 6. ADMIN
-- ============================================================

CREATE TABLE admins (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id         INTEGER NOT NULL UNIQUE,
    employee_id     TEXT NOT NULL UNIQUE,
    department_id   INTEGER,
    designation     TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_admin_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_admin_department
        FOREIGN KEY (department_id)
        REFERENCES departments(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 7. SPECIALISATION
-- ============================================================

CREATE TABLE specialisations (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name            TEXT NOT NULL UNIQUE,
    department_id   INTEGER NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_specialisation_department
        FOREIGN KEY (department_id)
        REFERENCES departments(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 8. DOCTOR
-- ============================================================

CREATE TABLE doctors (
    id                      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id                 INTEGER NOT NULL UNIQUE,
    specialisation_id       INTEGER NOT NULL,

    qualification           TEXT NOT NULL,
    registration_no         TEXT NOT NULL UNIQUE,
    years_experience        SMALLINT NOT NULL,

    consultation_fee_minor  BIGINT NOT NULL DEFAULT 0,

    bio                     TEXT,
    status                  doctor_status NOT NULL DEFAULT 'ACTIVE',

    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_doctor_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_doctor_specialisation
        FOREIGN KEY (specialisation_id)
        REFERENCES specialisations(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_doctor_experience
        CHECK (years_experience >= 0),

    CONSTRAINT chk_consultation_fee
        CHECK (consultation_fee_minor >= 0)
);


-- ============================================================
-- 9. DOCTOR AVAILABILITY
-- ============================================================

CREATE TABLE doctor_availability (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    doctor_id           INTEGER NOT NULL,

    day_of_week         SMALLINT NOT NULL,
    start_time          TIME NOT NULL,
    end_time            TIME NOT NULL,

    slot_duration_min   SMALLINT NOT NULL,

    valid_from          DATE NOT NULL,
    valid_to            DATE,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_availability_doctor
        FOREIGN KEY (doctor_id)
        REFERENCES doctors(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_day_of_week
        CHECK (day_of_week BETWEEN 1 AND 7),

    CONSTRAINT chk_availability_time
        CHECK (end_time > start_time),

    CONSTRAINT chk_slot_duration
        CHECK (slot_duration_min > 0),

    CONSTRAINT chk_valid_dates
        CHECK (valid_to IS NULL OR valid_to >= valid_from)
);


-- ============================================================
-- 10. DOCTOR LEAVE
-- ============================================================

CREATE TABLE doctor_leave (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    doctor_id       INTEGER NOT NULL,

    start_date      DATE NOT NULL,
    end_date        DATE NOT NULL,
    reason          TEXT,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_leave_doctor
        FOREIGN KEY (doctor_id)
        REFERENCES doctors(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_leave_dates
        CHECK (end_date >= start_date)
);


-- ============================================================
-- 11. APPOINTMENT
-- ============================================================

CREATE TABLE appointments (
    id                      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    patient_id              INTEGER NOT NULL,
    doctor_id               INTEGER NOT NULL,

    starts_at               TIMESTAMPTZ NOT NULL,
    ends_at                 TIMESTAMPTZ NOT NULL,

    status                  appointment_status NOT NULL DEFAULT 'BOOKED',

    reason                  TEXT,

    booked_by_user_id       INTEGER NOT NULL,

    cancelled_at            TIMESTAMPTZ,
    cancellation_reason     TEXT,

    rescheduled_from_id     INTEGER,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_appointment_patient
        FOREIGN KEY (patient_id)
        REFERENCES patients(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_appointment_doctor
        FOREIGN KEY (doctor_id)
        REFERENCES doctors(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_appointment_booked_by
        FOREIGN KEY (booked_by_user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_appointment_rescheduled_from
        FOREIGN KEY (rescheduled_from_id)
        REFERENCES appointments(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_appointment_time
        CHECK (ends_at > starts_at)
);


-- ============================================================
-- 12. CONSULTATION
-- ============================================================

CREATE TABLE consultations (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    appointment_id      INTEGER NOT NULL UNIQUE,

    chief_complaint     TEXT NOT NULL,
    findings            TEXT,
    diagnosis           TEXT,
    advice              TEXT,

    follow_up_date      DATE,
    completed_at        TIMESTAMPTZ,

    deleted_at          TIMESTAMPTZ,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_consultation_appointment
        FOREIGN KEY (appointment_id)
        REFERENCES appointments(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 13. CONSULTATION AMENDMENT
-- ============================================================

CREATE TABLE consultation_amendments (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    consultation_id     INTEGER NOT NULL,
    author_user_id      INTEGER NOT NULL,

    text                TEXT NOT NULL,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_amendment_consultation
        FOREIGN KEY (consultation_id)
        REFERENCES consultations(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_amendment_author
        FOREIGN KEY (author_user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 14. MEDICINE
-- ============================================================

CREATE TABLE medicines (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name            TEXT NOT NULL,
    generic_name    TEXT,
    manufacturer    TEXT,

    strength        TEXT,
    dosage_form     TEXT NOT NULL,
    unit            TEXT NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ============================================================
-- 15. MEDICINE INVENTORY
-- ============================================================

CREATE TABLE medicine_inventory (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    medicine_id         INTEGER NOT NULL,

    batch_number        TEXT NOT NULL,

    quantity            INTEGER NOT NULL DEFAULT 0,

    purchase_price_minor BIGINT NOT NULL,
    selling_price_minor  BIGINT NOT NULL,

    manufacture_date    DATE,
    expiry_date         DATE,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_inventory_medicine
        FOREIGN KEY (medicine_id)
        REFERENCES medicines(id)
        ON DELETE RESTRICT,

    CONSTRAINT uq_medicine_batch
        UNIQUE (medicine_id, batch_number),

    CONSTRAINT chk_inventory_quantity
        CHECK (quantity >= 0),

    CONSTRAINT chk_purchase_price
        CHECK (purchase_price_minor >= 0),

    CONSTRAINT chk_selling_price
        CHECK (selling_price_minor >= 0),

    CONSTRAINT chk_inventory_dates
        CHECK (
            expiry_date IS NULL
            OR manufacture_date IS NULL
            OR expiry_date >= manufacture_date
        )
);


-- ============================================================
-- 16. PRESCRIPTION
-- ============================================================

CREATE TABLE prescriptions (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    consultation_id     INTEGER NOT NULL UNIQUE,

    issued_at           TIMESTAMPTZ NOT NULL,

    deleted_at          TIMESTAMPTZ,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_prescription_consultation
        FOREIGN KEY (consultation_id)
        REFERENCES consultations(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 17. PRESCRIPTION ITEM
-- ============================================================

CREATE TABLE prescription_items (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    prescription_id     INTEGER NOT NULL,
    medicine_id         INTEGER,

    drug_name           TEXT NOT NULL,
    strength            TEXT NOT NULL,
    dose                TEXT NOT NULL,
    frequency           TEXT NOT NULL,
    duration_days       SMALLINT NOT NULL,
    instructions        TEXT,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_prescription_item_prescription
        FOREIGN KEY (prescription_id)
        REFERENCES prescriptions(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_prescription_item_medicine
        FOREIGN KEY (medicine_id)
        REFERENCES medicines(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_prescription_duration
        CHECK (duration_days > 0)
);

-- ============================================================
-- 18. LAB TEST
-- ============================================================

CREATE TABLE lab_tests (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    code                TEXT NOT NULL UNIQUE,
    name                TEXT NOT NULL,

    sample_type         TEXT NOT NULL,

    price_minor         BIGINT NOT NULL,

    reference_range     TEXT,
    deleted_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_lab_test_price
        CHECK (price_minor >= 0)
);


-- ============================================================
-- 19. LAB ORDER
-- ============================================================

CREATE TABLE lab_orders (
    id                      INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    consultation_id         INTEGER NOT NULL,
    patient_id              INTEGER NOT NULL,
    ordered_by_doctor_id    INTEGER NOT NULL,

    status                  lab_order_status NOT NULL DEFAULT 'ORDERED',

    ordered_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    created_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_lab_order_consultation
        FOREIGN KEY (consultation_id)
        REFERENCES consultations(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_lab_order_patient
        FOREIGN KEY (patient_id)
        REFERENCES patients(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_lab_order_doctor
        FOREIGN KEY (ordered_by_doctor_id)
        REFERENCES doctors(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 20. LAB ORDER ITEM
-- ============================================================

CREATE TABLE lab_order_items (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    lab_order_id        INTEGER NOT NULL,
    lab_test_id         INTEGER NOT NULL,

    value               TEXT,
    unit                TEXT,

    abnormal_flag       BOOLEAN NOT NULL DEFAULT FALSE,

    report_file_url     TEXT,

    verified_by_user_id INTEGER,
    verified_at         TIMESTAMPTZ,

    reference_range     TEXT,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_lab_item_order
        FOREIGN KEY (lab_order_id)
        REFERENCES lab_orders(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_lab_item_test
        FOREIGN KEY (lab_test_id)
        REFERENCES lab_tests(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_lab_item_verifier
        FOREIGN KEY (verified_by_user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

        CONSTRAINT chk_lab_item_verification
        CHECK (
        (verified_at IS NULL) =
        (verified_by_user_id IS NULL)
        )
);




-- ============================================================
-- 21. WARD
-- ============================================================

CREATE TABLE wards (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name            TEXT NOT NULL,
    type            TEXT NOT NULL,
    floor           SMALLINT NOT NULL,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ============================================================
-- 22. BED
-- ============================================================

CREATE TABLE beds (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    ward_id             INTEGER NOT NULL,

    number              TEXT NOT NULL,

    status              bed_status NOT NULL DEFAULT 'AVAILABLE',

    daily_charge_minor  BIGINT NOT NULL DEFAULT 0,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_bed_ward
        FOREIGN KEY (ward_id)
        REFERENCES wards(id)
        ON DELETE RESTRICT,

    CONSTRAINT uq_bed_number_per_ward
        UNIQUE (ward_id, number),

    CONSTRAINT chk_daily_charge
        CHECK (daily_charge_minor >= 0)
);


-- ============================================================
-- 23. ADMISSION
-- ============================================================

CREATE TABLE admissions (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    patient_id          INTEGER NOT NULL,
    bed_id              INTEGER NOT NULL,
    attending_doctor_id INTEGER NOT NULL,

    admitted_at         TIMESTAMPTZ NOT NULL,
    discharged_at       TIMESTAMPTZ,

    discharge_summary   TEXT,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_admission_patient
        FOREIGN KEY (patient_id)
        REFERENCES patients(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_admission_bed
        FOREIGN KEY (bed_id)
        REFERENCES beds(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_admission_doctor
        FOREIGN KEY (attending_doctor_id)
        REFERENCES doctors(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_admission_dates
        CHECK (
            discharged_at IS NULL
            OR discharged_at >= admitted_at
        )
);


-- ============================================================
-- 24. INVOICE
-- ============================================================

CREATE TABLE invoices (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    patient_id      INTEGER NOT NULL,

    number          TEXT NOT NULL UNIQUE,

    status          invoice_status NOT NULL DEFAULT 'DRAFT',

    total_minor     BIGINT NOT NULL DEFAULT 0,

    issued_at       TIMESTAMPTZ,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_invoice_patient
        FOREIGN KEY (patient_id)
        REFERENCES patients(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_invoice_total
        CHECK (total_minor >= 0)
);


-- ============================================================
-- 25. INVOICE LINE ITEM
-- ============================================================

CREATE TABLE invoice_line_items (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    invoice_id          INTEGER NOT NULL,

    source_type         TEXT NOT NULL,
    source_id           INTEGER,

    description         TEXT NOT NULL,

    quantity            INTEGER NOT NULL DEFAULT 1,

    unit_price_minor    BIGINT NOT NULL,
    amount_minor        BIGINT NOT NULL,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_invoice_line_invoice
        FOREIGN KEY (invoice_id)
        REFERENCES invoices(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_line_quantity
        CHECK (quantity > 0),

    CONSTRAINT chk_line_unit_price
        CHECK (unit_price_minor >= 0),

    CONSTRAINT chk_line_amount
        CHECK (amount_minor >= 0)
);


-- ============================================================
-- 26. PAYMENT
-- ============================================================

CREATE TABLE payments (
    id                  INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    invoice_id          INTEGER NOT NULL,

    amount_minor        BIGINT NOT NULL,

    method              payment_method NOT NULL,

    reference           TEXT,

    received_by_user_id INTEGER NOT NULL,

    received_at         TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    created_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_payment_invoice
        FOREIGN KEY (invoice_id)
        REFERENCES invoices(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_payment_user
        FOREIGN KEY (received_by_user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_payment_amount
        CHECK (amount_minor > 0)
);


-- ============================================================
-- 27. NOTIFICATION
-- ============================================================

CREATE TABLE notifications (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id         INTEGER NOT NULL,

    type            TEXT NOT NULL,
    title           TEXT NOT NULL,
    body            TEXT NOT NULL,

    read_at         TIMESTAMPTZ,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_notification_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
);


-- ============================================================
-- 28. AUDIT LOG
-- ============================================================

CREATE TABLE audit_logs (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    actor_user_id   INTEGER NOT NULL,

    action          TEXT NOT NULL,

    entity_type     TEXT NOT NULL,
    entity_id       INTEGER,

    before_json     JSONB,
    after_json      JSONB,

    ip_address      INET,

    created_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
   # updated_at      TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_audit_actor
        FOREIGN KEY (actor_user_id)
        REFERENCES users(id)
        ON DELETE RESTRICT
);

CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Audit logs are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_log_modification();


-- ============================================================
-- IMPORTANT PARTIAL UNIQUE INDEXES
-- ============================================================


-- Only one non-cancelled appointment for a doctor
-- at a particular start time.

CREATE UNIQUE INDEX uq_active_doctor_appointment
ON appointments (doctor_id, starts_at)
WHERE status <> 'CANCELLED';


-- Only one active admission can occupy a bed.

CREATE UNIQUE INDEX uq_active_bed_admission
ON admissions (bed_id)
WHERE discharged_at IS NULL;


-- ============================================================
-- INDEXES FOR COMMON FOREIGN-KEY / SEARCH OPERATIONS
-- ============================================================

CREATE INDEX idx_patients_user_id
ON patients(user_id);

CREATE INDEX idx_doctors_specialisation_id
ON doctors(specialisation_id);

CREATE INDEX idx_doctors_user_id
ON doctors(user_id);

CREATE INDEX idx_admins_department_id
ON admins(department_id);

CREATE INDEX idx_availability_doctor_id
ON doctor_availability(doctor_id);

CREATE INDEX idx_doctor_leave_doctor_id
ON doctor_leave(doctor_id);

CREATE INDEX idx_appointments_patient_id
ON appointments(patient_id);

CREATE INDEX idx_appointments_doctor_id
ON appointments(doctor_id);

CREATE INDEX idx_appointments_starts_at
ON appointments(starts_at);

CREATE INDEX idx_consultations_appointment_id
ON consultations(appointment_id);

CREATE INDEX idx_prescriptions_consultation_id
ON prescriptions(consultation_id);

CREATE INDEX idx_prescription_items_medicine_id
ON prescription_items(medicine_id);

CREATE INDEX idx_inventory_medicine_id
ON medicine_inventory(medicine_id);

CREATE INDEX idx_inventory_expiry_date
ON medicine_inventory(expiry_date);

CREATE INDEX idx_lab_orders_patient_id
ON lab_orders(patient_id);

CREATE INDEX idx_lab_orders_doctor_id
ON lab_orders(ordered_by_doctor_id);

CREATE INDEX idx_lab_order_items_lab_order_id
ON lab_order_items(lab_order_id);

CREATE INDEX idx_admissions_patient_id
ON admissions(patient_id);

CREATE INDEX idx_admissions_doctor_id
ON admissions(attending_doctor_id);

CREATE INDEX idx_invoices_patient_id
ON invoices(patient_id);

CREATE INDEX idx_invoice_line_items_invoice_id
ON invoice_line_items(invoice_id);

CREATE INDEX idx_payments_invoice_id
ON payments(invoice_id);

CREATE INDEX idx_notifications_user_id
ON notifications(user_id);

CREATE INDEX idx_audit_logs_actor_user_id
ON audit_logs(actor_user_id);

CREATE INDEX idx_audit_logs_entity
ON audit_logs(entity_type, entity_id);