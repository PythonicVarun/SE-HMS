import type { AuthSessionResponse, LoginRequest, RegisterRequest, UserRole } from "@hms/shared";
import { createTransport } from "nodemailer";
import { Prisma, type PrismaClient, type user_status } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { createPatientRecord } from "../patients/index.js";
import type { AuthConfig } from "./config.js";
import { hashPassword, verifyAgainstDecoy, verifyPassword } from "./password.js";
import { createPasswordResetEmail } from "./password-reset-email.js";
import {
    createPasswordResetToken,
    createRefreshToken,
    hashRefreshToken,
    signAccessToken,
} from "./tokens.js";

export type AuthErrorCode =
    | "INVALID_CREDENTIALS"
    | "ACCOUNT_INACTIVE"
    | "INVALID_REFRESH_TOKEN"
    | "EMAIL_TAKEN";

export class AuthError extends HttpError {
    constructor(code: AuthErrorCode, status: number, message: string) {
        super(status, code, message);
    }
}

interface SessionUser {
    id: number;
    name: string;
    email: string;
    role: UserRole;
    status: user_status;
}

interface StoredUser extends SessionUser {
    password_hash: string;
    failed_login_attempts: number;
    locked_until: Date | null;
}

/** What the router needs: a body to send and a cookie to set. */
export interface IssuedSession {
    body: AuthSessionResponse;
    refreshToken: string;
    refreshExpiresAt: Date;
}

const CREDENTIALS_MESSAGE = "Email or password is incorrect";
const EMAIL_TAKEN_MESSAGE = "An account with this email address already exists";
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const LOGIN_FAILURE_LIMIT = 5;

export interface LoginAttemptContext {
    ipAddress: string | undefined;
    userAgent: string | undefined;
}

const recordLoginAttempt = async (
    prisma: PrismaClient,
    context: LoginAttemptContext,
    data: {
        user_id?: number;
        email?: string;
        success: boolean;
        failure_reason?: string;
    },
): Promise<void> => {
    await prisma.login_attempts.create({
        data: {
            ...data,
            ip_address: context.ipAddress,
            user_agent: context.userAgent,
        },
    });
};

const findUserByEmail = async (
    prisma: PrismaClient,
    email: string,
): Promise<StoredUser | undefined> =>
    (await prisma.users.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            status: true,
            password_hash: true,
            failed_login_attempts: true,
            locked_until: true,
        },
    })) ?? undefined;

/**
 * Mints an access token and stores a fresh refresh token.
 * Pass `replaces` to rotate the old refresh token.
 */
const issueSession = async (
    prisma: PrismaClient,
    config: AuthConfig,
    user: SessionUser,
    replaces?: number,
): Promise<IssuedSession> => {
    const refresh = createRefreshToken();
    const expiresAt = new Date(Date.now() + config.refreshTokenTtlMs);

    await prisma.$transaction(async (tx) => {
        const created = await tx.refresh_tokens.create({
            data: {
                user_id: user.id,
                token_hash: refresh.hash,
                expires_at: expiresAt,
            },
        });

        if (replaces === undefined) {
            return;
        }

        const spent = await tx.refresh_tokens.updateMany({
            where: {
                id: replaces,
                revoked_at: null,
            },
            data: {
                revoked_at: new Date(),
                replaced_by_id: created.id,
            },
        });

        if (spent.count === 0) {
            throw new AuthError(
                "INVALID_REFRESH_TOKEN",
                401,
                "Refresh token has already been used",
            );
        }
    });

    return {
        body: {
            accessToken: signAccessToken(
                {
                    userId: user.id,
                    role: user.role,
                },
                config,
            ),
            expiresIn: config.accessTokenTtlSeconds,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
        },
        refreshToken: refresh.token,
        refreshExpiresAt: expiresAt,
    };
};

const revokeEverySession = async (prisma: PrismaClient, userId: number): Promise<void> => {
    await prisma.refresh_tokens.updateMany({
        where: {
            user_id: userId,
            revoked_at: null,
        },
        data: {
            revoked_at: new Date(),
        },
    });
};

/**
 * Login for all roles.
 */
export const login = async (
    prisma: PrismaClient,
    config: AuthConfig,
    input: LoginRequest,
    context: LoginAttemptContext,
): Promise<IssuedSession> => {
    const user = await findUserByEmail(prisma, input.email);

    if (user === undefined) {
        await verifyAgainstDecoy(input.password);
        await recordLoginAttempt(prisma, context, {
            email: input.email,
            success: false,
            failure_reason: "INVALID_CREDENTIALS",
        });
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    if (user.locked_until !== null && user.locked_until > new Date()) {
        await verifyAgainstDecoy(input.password);
        await recordLoginAttempt(prisma, context, {
            user_id: user.id,
            email: input.email,
            success: false,
            failure_reason: "ACCOUNT_LOCKED",
        });
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    if (!(await verifyPassword(user.password_hash, input.password))) {
        await recordLoginAttempt(prisma, context, {
            user_id: user.id,
            email: input.email,
            success: false,
            failure_reason: "INVALID_CREDENTIALS",
        });
        const failedAttempts = await prisma.login_attempts.count({
            where: {
                user_id: user.id,
                success: false,
                failure_reason: "INVALID_CREDENTIALS",
                attempted_at: { gte: new Date(Date.now() - LOGIN_FAILURE_WINDOW_MS) },
            },
        });
        await prisma.users.update({
            where: { id: user.id },
            data: {
                failed_login_attempts: failedAttempts,
                locked_until:
                    failedAttempts >= LOGIN_FAILURE_LIMIT
                        ? new Date(Date.now() + LOGIN_LOCKOUT_MS)
                        : null,
            },
        });
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    if (user.status !== "ACTIVE") {
        await recordLoginAttempt(prisma, context, {
            user_id: user.id,
            email: input.email,
            success: false,
            failure_reason: "ACCOUNT_INACTIVE",
        });
        throw new AuthError("ACCOUNT_INACTIVE", 403, "This account is not active");
    }

    if (user.failed_login_attempts > 0 || user.locked_until !== null) {
        await prisma.users.update({
            where: { id: user.id },
            data: { failed_login_attempts: 0, locked_until: null },
        });
    }
    const session = await issueSession(prisma, config, user);
    await recordLoginAttempt(prisma, context, {
        user_id: user.id,
        email: input.email,
        success: true,
    });
    return session;
};

/**
 * Patient self-registration.
 *
 * Creates the users row and patients row in the same transaction.
 * A patient can only register as PATIENT.
 */
export const register = async (
    prisma: PrismaClient,
    config: AuthConfig,
    input: RegisterRequest,
    ipAddress?: string,
): Promise<IssuedSession> => {
    // Friendly check for the common case.
    if ((await findUserByEmail(prisma, input.email)) !== undefined) {
        throw new AuthError("EMAIL_TAKEN", 409, EMAIL_TAKEN_MESSAGE);
    }

    const passwordHash = await hashPassword(input.password);

    let created: SessionUser;

    try {
        created = await prisma.$transaction(async (tx) => {
            const user = await tx.users.create({
                data: {
                    name: input.name,
                    email: input.email,
                    password_hash: passwordHash,
                    role: "PATIENT",
                },
            });

            await createPatientRecord(
                tx,
                {
                    user_id: user.id,
                    name: input.name,
                    date_of_birth: new Date(input.date_of_birth),
                    gender: input.gender,
                    blood_group: input.blood_group,
                    phone: input.phone,
                    address: input.address,
                    emergency_contact: input.emergency_contact,
                    allergies: input.allergies,
                    chronic_conditions: input.chronic_conditions,
                },
                user.id,
                ipAddress,
            );

            return user;
        });
    } catch (error) {
        // Handles a concurrent registration with the same email.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new AuthError("EMAIL_TAKEN", 409, EMAIL_TAKEN_MESSAGE);
        }

        throw error;
    }

    // Automatically log the newly registered patient in.
    return issueSession(prisma, config, created);
};

/**
 * Refreshes an access token and rotates the refresh token.
 */
export const refreshSession = async (
    prisma: PrismaClient,
    config: AuthConfig,
    presented: string,
): Promise<IssuedSession> => {
    const stored = await prisma.refresh_tokens.findUnique({
        where: {
            token_hash: hashRefreshToken(presented),
        },
        include: {
            users: true,
        },
    });

    if (stored === null) {
        throw new AuthError("INVALID_REFRESH_TOKEN", 401, "Refresh token is not valid");
    }

    if (stored.revoked_at !== null) {
        await revokeEverySession(prisma, stored.user_id);

        throw new AuthError("INVALID_REFRESH_TOKEN", 401, "Refresh token has already been used");
    }

    if (stored.expires_at.getTime() <= Date.now()) {
        throw new AuthError("INVALID_REFRESH_TOKEN", 401, "Refresh token has expired");
    }

    if (stored.users.status !== "ACTIVE") {
        throw new AuthError("ACCOUNT_INACTIVE", 403, "This account is not active");
    }

    return issueSession(prisma, config, stored.users, stored.id);
};

export const logout = async (prisma: PrismaClient, presented: string): Promise<void> => {
    await prisma.refresh_tokens.updateMany({
        where: {
            token_hash: hashRefreshToken(presented),
            revoked_at: null,
        },
        data: {
            revoked_at: new Date(),
        },
    });
};

/**
 * Creates a password reset token and sends the reset email.
 */
export const requestPasswordReset = async (
    prisma: PrismaClient,
    config: AuthConfig,
    email: string,
): Promise<void> => {
    if (config.mail === undefined) {
        throw new Error(
            "SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM and PASSWORD_RESET_URL are required",
        );
    }

    const link = new URL(config.mail.resetUrl);

    const user = await prisma.users.findFirst({
        where: { email: { equals: email, mode: "insensitive" } },
        select: { id: true, name: true, email: true },
    });

    // Don't reveal whether an account exists.
    if (user === null) {
        return;
    }

    const token = createPasswordResetToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await prisma.$transaction(async (tx) => {
        // Invalidate previous unused reset tokens.
        await tx.password_reset_tokens.updateMany({
            where: {
                user_id: user.id,
                used_at: null,
            },
            data: {
                used_at: new Date(),
            },
        });

        await tx.password_reset_tokens.create({
            data: {
                user_id: user.id,
                token_hash: token.hash,
                expires_at: expiresAt,
            },
        });
    });

    link.searchParams.set("token", token.token);

    const transporter = createTransport({
        host: config.mail.host,
        port: config.mail.port,
        secure: config.mail.port === 465,
        auth: {
            user: config.mail.user,
            pass: config.mail.password,
        },
    });
    const emailContent = createPasswordResetEmail({
        recipientName: user.name,
        resetUrl: link.toString(),
        expiresInMinutes: RESET_TOKEN_TTL_MS / (60 * 1000),
    });
    await transporter.sendMail({
        from: config.mail.from,
        to: user.email,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
    });
};

/**
 * Resets a user's password using a valid reset token.
 */
export const resetPassword = async (
    prisma: PrismaClient,
    token: string,
    password: string,
): Promise<void> => {
    const checkedAt = new Date();

    const stored = await prisma.password_reset_tokens.findUnique({
        where: {
            token_hash: hashRefreshToken(token),
        },
    });

    if (stored === null || stored.used_at !== null || stored.expires_at <= checkedAt) {
        throw new HttpError(400, "INVALID_RESET_TOKEN", "Reset link is invalid or expired");
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();

    await prisma.$transaction(async (tx) => {
        // Atomically consume the reset token.
        const spent = await tx.password_reset_tokens.updateMany({
            where: {
                id: stored.id,
                used_at: null,
                expires_at: {
                    gt: now,
                },
            },
            data: {
                used_at: now,
            },
        });

        if (spent.count !== 1) {
            throw new HttpError(400, "INVALID_RESET_TOKEN", "Reset link is invalid or expired");
        }

        // Change password.
        await tx.users.update({
            where: {
                id: stored.user_id,
            },
            data: {
                password_hash: passwordHash,
            },
        });

        // Invalidate existing sessions.
        await tx.refresh_tokens.updateMany({
            where: {
                user_id: stored.user_id,
                revoked_at: null,
            },
            data: {
                revoked_at: now,
            },
        });

        // Invalidate any other reset tokens.
        await tx.password_reset_tokens.updateMany({
            where: {
                user_id: stored.user_id,
                used_at: null,
            },
            data: {
                used_at: now,
            },
        });
    });
};
