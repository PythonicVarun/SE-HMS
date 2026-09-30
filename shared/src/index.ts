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

export const loginRequestSchema = z.object({
    // Tidied before it is checked, not after. Chaining .trim() onto z.email() runs
    // the check first, and a pasted address with a space on the end fails it.
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    // Capped so nobody can hand the hasher a megabyte of text. Strength rules for
    // new passwords are AUTH-10, they belong on the write path.
    password: z.string().min(1).max(256),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
    token: z.string().min(1).max(128),
    password: z.string().min(8).max(256),
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const passwordResetResponseSchema = z.object({ message: z.string().min(1) });
export type PasswordResetResponse = z.infer<typeof passwordResetResponseSchema>;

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

// Every failure the API returns looks like this, so the client parses one shape
// whatever went wrong. code is for branching, message is for reading.
export const apiErrorResponseSchema = z.object({
    error: z.object({
        code: z.string().min(1),
        message: z.string().min(1),
    }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;
