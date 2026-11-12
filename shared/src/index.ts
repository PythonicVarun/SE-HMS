/**
 * Contracts shared by the API and the client.
 */
import { z } from "zod";

export const helloResponseSchema = z.object({
    service: z.literal("hms-api"),
    message: z.string().min(1),
});

export type HelloResponse = z.infer<typeof helloResponseSchema>;

export const healthResponseSchema = z.object({
    status: z.literal("ok"),
    uptime: z.number().nonnegative(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const publicOverviewResponseSchema = z.object({
    departments: z.array(
        z.object({
            id: z.number().int().positive(),
            name: z.string().min(1),
            description: z.string().nullable(),
            specialisations: z.array(z.string().min(1)),
        }),
    ),
    active_doctors: z.number().int().nonnegative(),
    registered_patients: z.number().int().nonnegative(),
    appointments_today: z.number().int().nonnegative(),
    available_beds: z.number().int().nonnegative(),
});

export type PublicOverviewResponse = z.infer<typeof publicOverviewResponseSchema>;

// Auth contracts. One login endpoint serves every role.
export const userRoleSchema = z.enum([
    "PATIENT",
    "DOCTOR",
    "RECEPTIONIST",
    "ADMIN",
    "LAB_TECHNICIAN",
    "PHARMACIST",
    "SUPER_ADMIN",
]);

export type UserRole = z.infer<typeof userRoleSchema>;

// Tidied before it is checked, not after. Chaining .trim() onto z.email() runs the
// check first, and a pasted address with a space on the end fails it. Shared by
// login and registration so the two never drift apart.
const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const loginRequestSchema = z.object({
    email: emailSchema,
    // Capped so nobody can hand the hasher a megabyte of text. Strength rules for
    // new passwords are AUTH-10, they belong on the write path (registration).
    password: z.string().min(1).max(256),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const passwordResetRequestSchema = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});

export const passwordResetConfirmSchema = z.object({
    token: z.string().min(1).max(128),
    password: z.string().min(8).max(256),
});

export const authenticatedUserSchema = z.object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    email: z.email(),
    role: userRoleSchema,
});

export type AuthenticatedUser = z.infer<typeof authenticatedUserSchema>;

// Login and refresh both answer with this. The role comes back here and is never
// sent by the client, so nobody can ask for a role they do not have. The refresh
// token is missing on purpose, it goes back as an httpOnly cookie instead.
export const authSessionResponseSchema = z.object({
    accessToken: z.string().min(1),
    // Seconds, so the client can refresh before it expires.
    expiresIn: z.number().int().positive(),
    user: authenticatedUserSchema,
});

export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

// Patient self-registration. One form creates both the login (`users`) and the
// clinical record (`patients`) in the same request, so the two are always kept
// in step. AUTH-10.
export const genderSchema = z.enum(["MALE", "FEMALE", "OTHER"]);

export type Gender = z.infer<typeof genderSchema>;

export const bloodGroupSchema = z.enum([
    "A_POSITIVE",
    "A_NEGATIVE",
    "B_POSITIVE",
    "B_NEGATIVE",
    "AB_POSITIVE",
    "AB_NEGATIVE",
    "O_POSITIVE",
    "O_NEGATIVE",
]);

export type BloodGroup = z.infer<typeof bloodGroupSchema>;

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 120;
const PASSWORD_MIN_LENGTH = 8;
const PHONE_MIN_LENGTH = 7;
const PHONE_MAX_LENGTH = 20;
const ADDRESS_MAX_LENGTH = 500;
const EMERGENCY_CONTACT_MAX_LENGTH = 200;
const MEDICAL_NOTE_MAX_LENGTH = 1000;
// Generous rather than exact. The form rejects nonsense, the clinical record can
// always be corrected by staff later.
const MAX_PATIENT_AGE_YEARS = 130;

const isNotInTheFuture = (isoDate: string): boolean => new Date(isoDate).getTime() <= Date.now();

const isWithinPlausibleAge = (isoDate: string): boolean => {
    const earliestBirthDate = new Date();
    earliestBirthDate.setFullYear(earliestBirthDate.getFullYear() - MAX_PATIENT_AGE_YEARS);
    return new Date(isoDate).getTime() >= earliestBirthDate.getTime();
};

// AUTH-10: a login-worthy password, not just a long one. Length alone lets
// "aaaaaaaa" through.
const passwordSchema = z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
    .max(256)
    .regex(/[A-Za-z]/, "Password must contain at least one letter")
    .regex(/[0-9]/, "Password must contain at least one number");

// Optional free-text fields arrive as "" from an empty form control. Treated the
// same as not sending the field at all, rather than as a validation failure.
const optionalText = (maxLength: number) =>
    z
        .string()
        .trim()
        .max(maxLength)
        .optional()
        .transform((value) => (value === undefined || value.length === 0 ? undefined : value));

export const registerRequestSchema = z.object({
    name: z.string().trim().min(NAME_MIN_LENGTH, "Enter your full name").max(NAME_MAX_LENGTH),
    email: emailSchema,
    password: passwordSchema,
    // "YYYY-MM-DD", matching an <input type="date">.
    date_of_birth: z.iso
        .date()
        .refine(isNotInTheFuture, "Date of birth cannot be in the future")
        .refine(isWithinPlausibleAge, "Enter a valid date of birth"),
    gender: genderSchema,
    blood_group: bloodGroupSchema.optional(),
    phone: z
        .string()
        .trim()
        .min(PHONE_MIN_LENGTH, "Enter a valid phone number")
        .max(PHONE_MAX_LENGTH),
    address: optionalText(ADDRESS_MAX_LENGTH),
    emergency_contact: optionalText(EMERGENCY_CONTACT_MAX_LENGTH),
    allergies: optionalText(MEDICAL_NOTE_MAX_LENGTH),
    chronic_conditions: optionalText(MEDICAL_NOTE_MAX_LENGTH),
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

// Registration signs the new patient straight in, so it answers with exactly what
// login does.
export type RegisterResponse = AuthSessionResponse;

export const patientListQuerySchema = z.object({
    q: z.string().trim().max(120).optional(),
    gender: genderSchema.optional(),
    sort: z.enum(["name", "mrn", "created_at"]).default("name"),
    order: z.enum(["asc", "desc"]).default("asc"),
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

export const notificationListQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const notificationSchema = z.object({
    id: z.number().int().positive(),
    type: z.string().min(1),
    title: z.string().min(1),
    body: z.string(),
    read_at: z.iso.datetime().nullable(),
    created_at: z.iso.datetime(),
});

export const notificationListResponseSchema = z.object({
    notifications: z.array(notificationSchema),
    total: z.number().int().nonnegative(),
    unread_count: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    page_size: z.number().int().positive(),
});

export const notificationUnreadCountResponseSchema = z.object({
    unread_count: z.number().int().nonnegative(),
});

export type Notification = z.infer<typeof notificationSchema>;

export const patientListResponseSchema = z.object({
    patients: z.array(
        z.object({
            id: z.number().int().positive(),
            mrn: z.string().min(1),
            name: z.string().min(1),
            date_of_birth: z.string(),
            gender: genderSchema,
            phone: z.string().nullable(),
        }),
    ),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
});

export type PatientListResponse = z.infer<typeof patientListResponseSchema>;

export const doctorStatusSchema = z.enum(["ACTIVE", "ON_LEAVE", "INACTIVE", "RETIRED"]);

export type DoctorStatus = z.infer<typeof doctorStatusSchema>;

export const adminDoctorListQuerySchema = z.object({
    q: z.string().trim().max(120).optional(),
    specialisation_id: z.coerce.number().int().positive().optional(),
    status: doctorStatusSchema.optional(),
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminDoctorListQuery = z.infer<typeof adminDoctorListQuerySchema>;

export const adminDoctorListResponseSchema = z.object({
    doctors: z.array(
        z.object({
            id: z.number().int().positive(),
            name: z.string().min(1),
            specialisation_id: z.number().int().positive(),
            specialisation: z.string().min(1),
            department: z.string().min(1),
            qualification: z.string().min(1),
            registration_no: z.string().min(1),
            years_experience: z.number().int().nonnegative(),
            consultation_fee_minor: z.string().regex(/^\d+$/),
            status: doctorStatusSchema,
        }),
    ),
    specialisations: z.array(
        z.object({ id: z.number().int().positive(), name: z.string().min(1) }),
    ),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
});

export type AdminDoctorListResponse = z.infer<typeof adminDoctorListResponseSchema>;

export const doctorDirectoryQuerySchema = z.object({
    q: z.string().trim().max(120).optional(),
    specialisation_id: z.coerce.number().int().positive().optional(),
    department_id: z.coerce.number().int().positive().optional(),
    sort: z.enum(["name", "experience", "fee"]).default("name"),
    page: z.coerce.number().int().positive().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type DoctorDirectoryQuery = z.infer<typeof doctorDirectoryQuerySchema>;

const publicDoctorShape = z.object({
    id: z.number().int().positive(),
    name: z.string().min(1),
    specialisation_id: z.number().int().positive(),
    specialisation: z.string().min(1),
    department_id: z.number().int().positive(),
    department: z.string().min(1),
    qualification: z.string().min(1),
    registration_no: z.string().min(1),
    years_experience: z.number().int().nonnegative(),
    consultation_fee_minor: z.string().regex(/^\d+$/),
    bio: z.string(),
    status: doctorStatusSchema,
});

export const doctorDirectoryResponseSchema = z.object({
    doctors: z.array(publicDoctorShape),
    specialisations: z.array(
        z.object({
            id: z.number().int().positive(),
            name: z.string().min(1),
            department_id: z.number().int().positive(),
            department: z.string().min(1),
        }),
    ),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
});

export type DoctorDirectoryResponse = z.infer<typeof doctorDirectoryResponseSchema>;

export const auditLogListQuerySchema = z
    .object({
        actor: z.string().trim().max(120).optional(),
        entity_type: z.string().trim().max(100).optional(),
        start_date: z.iso.date().optional(),
        end_date: z.iso.date().optional(),
        page: z.coerce.number().int().positive().default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(20),
    })
    .refine(
        (value) =>
            value.start_date === undefined ||
            value.end_date === undefined ||
            value.end_date >= value.start_date,
        {
            path: ["end_date"],
            message: "End date must be on or after start date",
        },
    );

export type AuditLogListQuery = z.infer<typeof auditLogListQuerySchema>;

export const auditLogListResponseSchema = z.object({
    audit_logs: z.array(
        z.object({
            id: z.number().int().positive(),
            created_at: z.string(),
            action: z.string().min(1),
            entity_type: z.string().min(1),
            entity_id: z.number().int().positive().nullable(),
            actor: z.object({
                id: z.number().int().positive(),
                name: z.string().min(1),
                role: userRoleSchema,
            }),
        }),
    ),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
    total: z.number().int().nonnegative(),
});

export type AuditLogListResponse = z.infer<typeof auditLogListResponseSchema>;

export const patientProfileResponseSchema = z.object({
    patient: z.object({
        id: z.number().int().positive(),
        mrn: z.string().min(1),
        name: z.string().min(1),
        date_of_birth: z.string(),
        gender: genderSchema,
        blood_group: bloodGroupSchema.nullable().optional(),
        phone: z.string().nullable(),
        address: z.string().nullable(),
        emergency_contact: z.string().nullable(),
        allergies: z.string().nullable().optional(),
        chronic_conditions: z.string().nullable().optional(),
    }),
    permissions: z.object({
        clinical: z.boolean(),
        billing: z.boolean(),
    }),
    appointments: z.array(
        z.object({
            id: z.number().int().positive(),
            starts_at: z.string(),
            ends_at: z.string(),
            status: z.string(),
            doctor_id: z.number().int().positive(),
            doctor_name: z.string(),
        }),
    ),
    consultations: z.array(
        z.object({
            id: z.number().int().positive(),
            chief_complaint: z.string(),
            findings: z.string().nullable(),
            diagnosis: z.string().nullable(),
            advice: z.string().nullable(),
            follow_up_date: z.string().nullable(),
            completed_at: z.string().nullable(),
            prescription_id: z.number().int().positive().nullable().optional(),
            prescription: z
                .object({
                    issued_at: z.string(),
                    items: z.array(
                        z.object({
                            id: z.number().int().positive(),
                            drug_name: z.string(),
                            strength: z.string(),
                            dose: z.string(),
                            frequency: z.string(),
                            duration_days: z.number().int(),
                            instructions: z.string().nullable(),
                        }),
                    ),
                })
                .nullable()
                .optional(),
        }),
    ),
    lab_reports: z.array(
        z.object({
            id: z.number().int().positive(),
            status: z.string(),
            ordered_at: z.string(),
            items: z.array(
                z.object({
                    test_name: z.string(),
                    value: z.string().nullable(),
                    unit: z.string().nullable(),
                    reference_range: z.string().nullable(),
                    abnormal_flag: z.boolean(),
                    report_file_url: z.string().nullable(),
                }),
            ),
        }),
    ),
    invoices: z.array(
        z.object({
            id: z.number().int().positive(),
            number: z.string(),
            status: z.string(),
            total_minor: z.string(),
            issued_at: z.string().nullable(),
            items: z
                .array(
                    z.object({
                        id: z.number().int().positive(),
                        description: z.string(),
                        quantity: z.number().int().positive(),
                        unit_price_minor: z.string(),
                        amount_minor: z.string(),
                    }),
                )
                .optional(),
            payments: z.array(
                z.object({
                    amount_minor: z.string(),
                    method: z.string(),
                    received_at: z.string(),
                }),
            ),
        }),
    ),
});

export type PatientProfileResponse = z.infer<typeof patientProfileResponseSchema>;

const dashboardAppointmentSchema = z.object({
    id: z.number().int().positive(),
    starts_at: z.string(),
    status: z.string(),
    patient_name: z.string(),
    doctor_name: z.string().optional(),
});

export const roleDashboardResponseSchema = z.discriminatedUnion("role", [
    z.object({
        role: z.literal("DOCTOR"),
        today_appointments: z.array(dashboardAppointmentSchema),
        week_appointments: z.array(dashboardAppointmentSchema),
        checked_in: z.array(dashboardAppointmentSchema),
        follow_ups_due: z.array(
            z.object({
                consultation_id: z.number().int().positive(),
                patient_name: z.string(),
            }),
        ),
        pending_lab_results: z.number().int().nonnegative(),
    }),
    z.object({
        role: z.literal("RECEPTIONIST"),
        today_appointments: z.array(dashboardAppointmentSchema),
        check_in_queue: z.array(dashboardAppointmentSchema),
        available_beds: z.number().int().nonnegative(),
        total_beds: z.number().int().nonnegative(),
        unpaid_invoices: z.array(
            z.object({
                id: z.number().int().positive(),
                number: z.string(),
                patient_name: z.string(),
                total_minor: z.string(),
                outstanding_minor: z.string(),
            }),
        ),
    }),
    z.object({
        role: z.enum(["ADMIN", "SUPER_ADMIN"]),
        appointment_volume: z.array(
            z.object({ date: z.string(), count: z.number().int().nonnegative() }),
        ),
        occupied_beds: z.number().int().nonnegative(),
        total_beds: z.number().int().nonnegative(),
        revenue_minor: z.string(),
        active_users: z.number().int().nonnegative(),
    }),
]);

export type RoleDashboardResponse = z.infer<typeof roleDashboardResponseSchema>;

// Every failure the API returns looks like this, so the client parses one shape
// whatever went wrong. code is for branching, message is for reading.
export const apiErrorResponseSchema = z.object({
    error: z.object({
        code: z.string().min(1),
        message: z.string().min(1),
    }),
});

export const createStaffRequestSchema = z.object({
    name: z.string().trim().min(2).max(120),
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(["DOCTOR", "RECEPTIONIST", "ADMIN"]),
});

export type CreateStaffRequest = z.infer<typeof createStaffRequestSchema>;

export const createStaffResponseSchema = z.object({
    id: z.number().int().positive(),
});

export type CreateStaffResponse = z.infer<typeof createStaffResponseSchema>;

export const createDoctorRequestSchema = z.object({
    user_id: z.number().int().positive(),
    specialisation_id: z.number().int().positive(),
    qualification: z.string().trim().min(2).max(120),
    registration_no: z.string().trim().min(1).max(100),
    years_experience: z.number().int().min(0).max(100),
    consultation_fee_minor: z.number().int().nonnegative(),
    bio: optionalText(1000),
});

export type CreateDoctorRequest = z.infer<typeof createDoctorRequestSchema>;

const isoTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export const doctorAvailabilityRequestSchema = z
    .object({
        day_of_week: z.number().int().min(1).max(7),
        start_time: isoTimeSchema,
        end_time: isoTimeSchema,
        slot_duration_min: z.number().int().min(1).max(600),
        valid_from: z.iso.date(),
        valid_to: z.iso.date().nullable().optional(),
    })
    .refine((value) => value.end_time > value.start_time, {
        path: ["end_time"],
        message: "End time must be after start time",
    })
    .refine(
        (value) =>
            value.valid_to === undefined ||
            value.valid_to === null ||
            value.valid_to >= value.valid_from,
        {
            path: ["valid_to"],
            message: "End date must be on or after start date",
        },
    );

export type DoctorAvailabilityRequest = z.infer<typeof doctorAvailabilityRequestSchema>;

export const doctorAvailabilityResponseSchema = z.object({
    id: z.number().int().positive(),
    day_of_week: z.number().int().min(1).max(7),
    start_time: isoTimeSchema,
    end_time: isoTimeSchema,
    slot_duration_min: z.number().int().positive(),
    valid_from: z.iso.date(),
    valid_to: z.iso.date().nullable(),
});

export type DoctorAvailabilityResponse = z.infer<typeof doctorAvailabilityResponseSchema>;

export const doctorAvailabilityListResponseSchema = z.object({
    availability: z.array(doctorAvailabilityResponseSchema),
});

export const doctorLeaveRequestSchema = z
    .object({
        start_date: z.iso.date(),
        end_date: z.iso.date(),
        reason: z.string().trim().max(500).optional(),
    })
    .refine((value) => value.end_date >= value.start_date, {
        path: ["end_date"],
        message: "End date must be on or after start date",
    });

export type DoctorLeaveRequest = z.infer<typeof doctorLeaveRequestSchema>;

export const doctorLeaveResponseSchema = z.object({
    id: z.number().int().positive(),
    start_date: z.iso.date(),
    end_date: z.iso.date(),
    reason: z.string().nullable(),
});

export type DoctorLeaveResponse = z.infer<typeof doctorLeaveResponseSchema>;

export const publicDoctorLeaveResponseSchema = doctorLeaveResponseSchema.omit({ reason: true });
export type PublicDoctorLeaveResponse = z.infer<typeof publicDoctorLeaveResponseSchema>;

export const doctorLeaveListResponseSchema = z.object({
    leave: z.array(doctorLeaveResponseSchema),
});

export const doctorLeaveCreateResponseSchema = z.object({
    leave: doctorLeaveResponseSchema,
    cancelled_appointments: z.number().int().nonnegative(),
});

export const doctorDirectoryDetailResponseSchema = z.object({
    doctor: publicDoctorShape,
    availability: z.array(doctorAvailabilityResponseSchema),
    leave: z.array(publicDoctorLeaveResponseSchema),
});

export type DoctorDirectoryDetailResponse = z.infer<typeof doctorDirectoryDetailResponseSchema>;

export const createDoctorResponseSchema = z.object({
    id: z.number().int().positive(),
});

export type CreateDoctorResponse = z.infer<typeof createDoctorResponseSchema>;

export const updateAccountStatusSchema = z.object({
    status: z.enum(["ACTIVE", "SUSPENDED"]),
});

export type UpdateAccountStatusRequest = z.infer<typeof updateAccountStatusSchema>;

export const adminUserListResponseSchema = z.object({
    users: z.array(
        z.object({
            id: z.number().int().positive(),
            name: z.string().min(1),
            email: emailSchema,
            role: userRoleSchema,
            status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]),
            created_at: z.string().datetime(),
            patient_id: z.number().int().positive().nullable(),
            has_patient_profile: z.boolean(),
            has_doctor_profile: z.boolean(),
            has_admin_profile: z.boolean(),
        }),
    ),
});

export type AdminUserListResponse = z.infer<typeof adminUserListResponseSchema>;

export const updateUserRoleSchema = z.object({
    role: userRoleSchema,
    doctor_profile: z
        .object({
            specialisation_id: z.number().int().positive(),
            qualification: z.string().trim().min(2).max(120),
            registration_no: z.string().trim().min(1).max(100),
            years_experience: z.number().int().min(0).max(100),
            consultation_fee_minor: z.number().int().nonnegative(),
            bio: optionalText(1000),
        })
        .optional(),
});

export type UpdateUserRoleRequest = z.infer<typeof updateUserRoleSchema>;

export const updateUserRoleResponseSchema = z.object({
    id: z.number().int().positive(),
    role: userRoleSchema,
});

export type UpdateUserRoleResponse = z.infer<typeof updateUserRoleResponseSchema>;

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export const invoiceLineItemSchema = z.object({
    id: z.number().int().positive(),
    source_type: z.enum(["CONSULTATION", "LAB_TEST", "BED_CHARGE"]),
    source_id: z.number().int().positive().nullable(),
    description: z.string().min(1),
    quantity: z.number().int().positive(),
    unit_price_minor: z.string().regex(/^\d+$/),
    amount_minor: z.string().regex(/^\d+$/),
});

export const invoiceResponseSchema = z.object({
    id: z.number().int().positive(),
    number: z.string().min(1),
    encounter_id: z.number().int().positive(),
    patient_id: z.number().int().positive(),
    status: z.enum(["DRAFT", "ISSUED", "PARTIALLY_PAID", "PAID", "CANCELLED"]),
    subtotal_minor: z.string().regex(/^\d+$/),
    total_minor: z.string().regex(/^\d+$/),
    outstanding_minor: z.string().regex(/^\d+$/),
    line_items: z.array(invoiceLineItemSchema),
    payments: z.array(
        z.object({
            id: z.number().int().positive(),
            amount_minor: z.string().regex(/^[1-9]\d*$/),
            method: z.enum(["CASH", "CARD", "UPI"]),
            reference: z.string().nullable(),
            received_at: z.string(),
        }),
    ),
});

export type InvoiceResponse = z.infer<typeof invoiceResponseSchema>;

export const unbilledLabChargesResponseSchema = z.object({
    charges: z.array(
        z.object({
            source_id: z.number().int().positive(),
            encounter_id: z.number().int().positive(),
            order_id: z.number().int().positive(),
            order_status: z.string().min(1),
            patient_name: z.string().min(1),
            test_name: z.string().min(1),
            price_minor: z.string().regex(/^\d+$/),
        }),
    ),
});

export type UnbilledLabChargesResponse = z.infer<typeof unbilledLabChargesResponseSchema>;

export const postChargeRequestSchema = z.object({
    encounter_id: z.number().int().positive(),
});

export type PostChargeRequest = z.infer<typeof postChargeRequestSchema>;

export const postSourceChargeRequestSchema = z.object({
    encounter_id: z.number().int().positive(),
    source_id: z.number().int().positive(),
});

export type PostSourceChargeRequest = z.infer<typeof postSourceChargeRequestSchema>;

export const recordPaymentRequestSchema = z.object({
    amount_minor: z
        .string()
        .regex(/^[1-9]\d*$/)
        .max(19)
        .refine(
            (amount) =>
                /^[1-9]\d*$/.test(amount) &&
                (amount.length < 19 || amount <= "9223372036854775807"),
        ),
    method: z.enum(["CASH", "CARD", "UPI"]),
    reference: z.string().trim().min(1).max(120),
});

export type RecordPaymentRequest = z.infer<typeof recordPaymentRequestSchema>;

export const toTitleCase = (str: string): string => {
    return str.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
};

// ---------------------------------------------------------------------------
// Consultation, prescription and amendment contracts (HMS-62)
// ---------------------------------------------------------------------------

// FR-CON-3: prescription item input, validated at the API boundary.
export const prescriptionItemInputSchema = z.object({
    drug_name: z.string().trim().min(1, "Enter the drug name").max(200),
    strength: z.string().trim().min(1, "Enter the strength").max(100),
    dose: z.string().trim().min(1, "Enter the dose").max(100),
    frequency: z.string().trim().min(1, "Enter the frequency").max(100),
    duration_days: z
        .number()
        .int()
        .positive("Duration must be at least one day")
        .max(365, "Duration cannot exceed 365 days"),
    instructions: z
        .string()
        .trim()
        .max(500)
        .optional()
        .nullable()
        .transform((v) => (v === undefined || v === null || v.length === 0 ? null : v)),
    medicine_id: z
        .number()
        .int()
        .positive()
        .optional()
        .nullable()
        .transform((v) => (v === undefined || v === null ? null : v)),
});

export type PrescriptionItemInput = z.infer<typeof prescriptionItemInputSchema>;

export const createPrescriptionRequestSchema = z.object({
    items: z
        .array(prescriptionItemInputSchema)
        .min(1, "Add at least one prescription item")
        .max(50),
});

export type CreatePrescriptionRequest = z.infer<typeof createPrescriptionRequestSchema>;

// Prescription response shapes, reused in detail and history responses.
const prescriptionItemResponseShape = z.object({
    id: z.number().int().positive(),
    drug_name: z.string(),
    strength: z.string(),
    dose: z.string(),
    frequency: z.string(),
    duration_days: z.number().int(),
    instructions: z.string().nullable(),
    medicine_id: z.number().int().positive().nullable(),
});

export const prescriptionResponseSchema = z.object({
    id: z.number().int().positive(),
    consultation_id: z.number().int().positive(),
    issued_at: z.string(),
    items: z.array(prescriptionItemResponseShape),
});

export type PrescriptionResponse = z.infer<typeof prescriptionResponseSchema>;

// FR-CON-6: amendment input.
export const createAmendmentRequestSchema = z.object({
    text: z.string().trim().min(1, "Enter the amendment text").max(5000),
});

export type CreateAmendmentRequest = z.infer<typeof createAmendmentRequestSchema>;

// Amendment response, used both standalone and nested in consultation detail.
const amendmentResponseShape = z.object({
    id: z.number().int().positive(),
    author_name: z.string(),
    text: z.string(),
    created_at: z.string(),
});

export const amendmentResponseSchema = z.object({
    id: z.number().int().positive(),
    consultation_id: z.number().int().positive(),
    author_user_id: z.number().int().positive(),
    author_name: z.string(),
    text: z.string(),
    created_at: z.string(),
});

export type AmendmentResponse = z.infer<typeof amendmentResponseSchema>;

// Consultation detail, returned when a doctor opens a single consultation.
export const consultationDetailResponseSchema = z.object({
    id: z.number().int().positive(),
    appointment_id: z.number().int().positive(),
    chief_complaint: z.string(),
    findings: z.string().nullable(),
    diagnosis: z.string().nullable(),
    advice: z.string().nullable(),
    follow_up_date: z.string().nullable(),
    completed_at: z.string().nullable(),
    created_at: z.string(),
    doctor_name: z.string(),
    doctor_registration_no: z.string(),
    patient_id: z.number().int().positive(),
    patient_name: z.string(),
    prescription: prescriptionResponseSchema.nullable(),
    amendments: z.array(amendmentResponseShape),
});

export type ConsultationDetailResponse = z.infer<typeof consultationDetailResponseSchema>;

// FR-CON-4: patient clinical history while writing a consultation.
const historyPrescriptionShape = z
    .object({
        id: z.number().int().positive(),
        issued_at: z.string(),
        items: z.array(prescriptionItemResponseShape),
    })
    .nullable();

const historyConsultationShape = z.object({
    id: z.number().int().positive(),
    chief_complaint: z.string(),
    findings: z.string().nullable(),
    diagnosis: z.string().nullable(),
    advice: z.string().nullable(),
    follow_up_date: z.string().nullable(),
    completed_at: z.string().nullable(),
    created_at: z.string(),
    doctor_name: z.string(),
    prescription: historyPrescriptionShape,
    amendments: z.array(amendmentResponseShape),
});

export const patientClinicalHistoryResponseSchema = z.object({
    patient: z.object({
        id: z.number().int().positive(),
        name: z.string(),
        allergies: z.string().nullable(),
        chronic_conditions: z.string().nullable(),
    }),
    consultations: z.array(historyConsultationShape),
});

export type PatientClinicalHistoryResponse = z.infer<typeof patientClinicalHistoryResponseSchema>;
// ---------------------------------------------------------------------------
// Lab test catalogue contracts (HMS-64 / FR-LAB-1)
// ---------------------------------------------------------------------------

const LAB_TEST_CODE_MAX = 50;
const LAB_TEST_NAME_MAX = 200;
const LAB_SAMPLE_TYPE_MAX = 100;
const LAB_REFERENCE_RANGE_MAX = 200;

export const createLabTestRequestSchema = z.object({
    code: z.string().trim().min(1, "Enter a test code").max(LAB_TEST_CODE_MAX),
    name: z.string().trim().min(1, "Enter the test name").max(LAB_TEST_NAME_MAX),
    sample_type: z.string().trim().min(1, "Enter the sample type").max(LAB_SAMPLE_TYPE_MAX),
    price_minor: z
        .number()
        .int("Price must be a whole number (in minor units)")
        .nonnegative("Price cannot be negative"),
    reference_range: z.string().trim().max(LAB_REFERENCE_RANGE_MAX).nullable().optional(),
});

export type CreateLabTestRequest = z.infer<typeof createLabTestRequestSchema>;

export const updateLabTestRequestSchema = z.object({
    code: z.string().trim().min(1, "Enter a test code").max(LAB_TEST_CODE_MAX).optional(),
    name: z.string().trim().min(1, "Enter the test name").max(LAB_TEST_NAME_MAX).optional(),
    sample_type: z
        .string()
        .trim()
        .min(1, "Enter the sample type")
        .max(LAB_SAMPLE_TYPE_MAX)
        .optional(),
    price_minor: z
        .number()
        .int("Price must be a whole number (in minor units)")
        .nonnegative("Price cannot be negative")
        .optional(),
    reference_range: z.string().trim().max(LAB_REFERENCE_RANGE_MAX).nullable().optional(),
});

export type UpdateLabTestRequest = z.infer<typeof updateLabTestRequestSchema>;

export const labTestResponseSchema = z.object({
    id: z.number().int().positive(),
    code: z.string(),
    name: z.string(),
    sample_type: z.string(),
    price_minor: z.string().regex(/^\d+$/),
    reference_range: z.string().nullable(),
    created_at: z.string(),
    updated_at: z.string(),
});

export type LabTestResponse = z.infer<typeof labTestResponseSchema>;

export const labTestListResponseSchema = z.object({
    tests: z.array(labTestResponseSchema),
});

export type LabTestListResponse = z.infer<typeof labTestListResponseSchema>;

// ---------------------------------------------------------------------------
// Lab order contracts (HMS-64 / FR-LAB-2)
// ---------------------------------------------------------------------------

export const createLabOrderRequestSchema = z.object({
    test_ids: z
        .array(z.number().int().positive("Each test ID must be a positive integer"))
        .min(1, "Select at least one test to order")
        .max(50),
});

export type CreateLabOrderRequest = z.infer<typeof createLabOrderRequestSchema>;

const labOrderItemResponseShape = z.object({
    id: z.number().int().positive(),
    lab_test_id: z.number().int().positive(),
    test_code: z.string(),
    test_name: z.string(),
    reference_range: z.string().nullable(),
});

export const labOrderResponseSchema = z.object({
    id: z.number().int().positive(),
    consultation_id: z.number().int().positive(),
    patient_id: z.number().int().positive(),
    ordered_by_doctor_id: z.number().int().positive(),
    status: z.string(),
    ordered_at: z.string(),
    items: z.array(labOrderItemResponseShape),
});

export type LabOrderResponse = z.infer<typeof labOrderResponseSchema>;

const labOrderQueueItemSchema = labOrderResponseSchema.shape.items.element.extend({
    value: z.string().nullable(),
    unit: z.string().nullable(),
    abnormal_flag: z.boolean().nullable(),
    report_file_url: z.string().nullable(),
});

export const labOrderQueueResponseSchema = z.object({
    orders: z.array(
        labOrderResponseSchema.extend({
            patient_name: z.string(),
            doctor_name: z.string(),
            items: z.array(labOrderQueueItemSchema),
        }),
    ),
});

export type LabOrderQueueResponse = z.infer<typeof labOrderQueueResponseSchema>;

// ---------------------------------------------------------------------------
// Ward and bed contracts (HMS-70 / FR-WRD-1)
// ---------------------------------------------------------------------------

const WARD_NAME_MAX = 100;

export const bedStatusSchema = z.enum(["AVAILABLE", "OCCUPIED", "MAINTENANCE"]);

export type BedStatus = z.infer<typeof bedStatusSchema>;

export const createWardRequestSchema = z.object({
    name: z.string().trim().min(1, "Enter the ward name").max(WARD_NAME_MAX),
    type: z.string().trim().min(1, "Enter the ward type"),
    floor: z.number().int("Floor must be a whole number"),
});

export type CreateWardRequest = z.infer<typeof createWardRequestSchema>;

export const updateWardRequestSchema = z
    .object({
        name: z.string().trim().min(1, "Enter the ward name").max(WARD_NAME_MAX).optional(),
        type: z.string().trim().min(1, "Enter the ward type").optional(),
        floor: z.number().int("Floor must be a whole number").optional(),
    })
    .refine((value) => Object.keys(value).length > 0, "Enter at least one ward field to update");

export type UpdateWardRequest = z.infer<typeof updateWardRequestSchema>;

export const createBedRequestSchema = z.object({
    number: z.string().trim().min(1, "Enter the bed number"),
    status: bedStatusSchema.optional(),
    daily_charge_minor: z
        .number()
        .int("Charge must be a whole number (in minor units)")
        .nonnegative("Charge cannot be negative")
        .optional(),
});

export type CreateBedRequest = z.infer<typeof createBedRequestSchema>;

export const updateBedRequestSchema = z
    .object({
        number: z.string().trim().min(1, "Enter the bed number").optional(),
        status: bedStatusSchema.optional(),
        daily_charge_minor: z
            .number()
            .int("Charge must be a whole number (in minor units)")
            .nonnegative("Charge cannot be negative")
            .optional(),
    })
    .refine((value) => Object.keys(value).length > 0, "Enter at least one bed field to update");

export type UpdateBedRequest = z.infer<typeof updateBedRequestSchema>;

export const bedResponseSchema = z.object({
    id: z.number().int().positive(),
    ward_id: z.number().int().positive(),
    number: z.string(),
    status: bedStatusSchema,
    daily_charge_minor: z.string().regex(/^\d+$/),
});

export type BedResponse = z.infer<typeof bedResponseSchema>;

export const wardResponseSchema = z.object({
    id: z.number().int().positive(),
    name: z.string(),
    type: z.string(),
    floor: z.number().int(),
    beds: z.array(bedResponseSchema).optional(),
});

export type WardResponse = z.infer<typeof wardResponseSchema>;

export const wardListResponseSchema = z.array(wardResponseSchema);

export type WardListResponse = z.infer<typeof wardListResponseSchema>;

// ---------------------------------------------------------------------------
// Admission contracts (HMS-71 / FR-WRD-2, FR-WRD-4)
// ---------------------------------------------------------------------------

export const createAdmissionRequestSchema = z.object({
    patient_id: z.number().int().positive(),
    bed_id: z.number().int().positive(),
    attending_doctor_id: z.number().int().positive(),
    admitted_at: z.string().datetime().optional(),
});

export type CreateAdmissionRequest = z.infer<typeof createAdmissionRequestSchema>;

export const dischargeAdmissionRequestSchema = z.object({
    encounter_id: z.number().int().positive(),
    discharge_summary: z.string().trim().min(1).max(5000),
});

export type DischargeAdmissionRequest = z.infer<typeof dischargeAdmissionRequestSchema>;

export const admissionResponseSchema = z.object({
    id: z.number().int().positive(),
    patient_id: z.number().int().positive(),
    bed_id: z.number().int().positive(),
    attending_doctor_id: z.number().int().positive(),
    admitted_at: z.string().datetime(),
    discharged_at: z.string().datetime().nullable(),
    discharge_summary: z.string().nullable(),
});

export type AdmissionResponse = z.infer<typeof admissionResponseSchema>;

export const enterLabResultsRequestSchema = z.object({
    items: z
        .array(
            z.object({
                id: z.number().int().positive(),
                value: z.string().trim().min(1).max(500),
                unit: z.string().trim().min(1).max(50),
                reference_range: z.string().trim().max(200).nullable().optional(),
                report_file_url: z
                    .url()
                    .regex(/^https?:\/\/[^?#]+\.pdf(?:[?#].*)?$/i, "Report must be a PDF URL")
                    .nullable()
                    .optional(),
            }),
        )
        .min(1)
        .max(50),
});

export type EnterLabResultsRequest = z.infer<typeof enterLabResultsRequestSchema>;

export const verifiedLabOrderResponseSchema = labOrderResponseSchema.extend({
    items: z.array(
        labOrderResponseSchema.shape.items.element.extend({
            value: z.string(),
            unit: z.string(),
            abnormal_flag: z.boolean(),
            report_file_url: z.string().nullable(),
        }),
    ),
});

export type VerifiedLabOrderResponse = z.infer<typeof verifiedLabOrderResponseSchema>;

// Appointment contracts (HMS-58)
export {
    ACTIVE_APPOINTMENT_STATUSES,
    type AppointmentStatus,
    type AvailableSlotsQuery,
    type AvailableSlotsResponse,
    appointmentMutationResponseSchema,
    appointmentStatusSchema,
    appointmentTransitionRequestSchema,
    availableSlotsQuerySchema,
    availableSlotsResponseSchema,
    type BookAppointmentRequest,
    type BookAppointmentResponse,
    bookAppointmentRequestSchema,
    bookAppointmentResponseSchema,
    type CompleteConsultationResponse,
    type ConsultationRequest,
    type ConsultationResponse,
    type ConsultationWorklistResponse,
    cancelAppointmentRequestSchema,
    completeConsultationResponseSchema,
    consultationRequestSchema,
    consultationResponseSchema,
    consultationWorklistResponseSchema,
    rescheduleAppointmentRequestSchema,
    type Slot,
    slotSchema,
    type UpdateConsultationRequest,
    updateConsultationRequestSchema,
} from "./appointments.js";
