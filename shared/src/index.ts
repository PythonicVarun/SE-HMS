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
    password: z.string().min(1).max(256),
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
    name: z
        .string()
        .trim()
        .min(NAME_MIN_LENGTH, "Enter your full name")
        .max(NAME_MAX_LENGTH),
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

// Every failure the API returns looks like this, so the client parses one shape
// whatever went wrong. code is for branching, message is for reading.
export const apiErrorResponseSchema = z.object({
    error: z.object({
        code: z.string().min(1),
        message: z.string().min(1),
    }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
