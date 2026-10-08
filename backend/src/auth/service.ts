import type { AuthSessionResponse, LoginRequest, UserRole } from "@hms/shared";
import { createTransport } from "nodemailer";
import type { PrismaClient, user_status } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import type { AuthConfig } from "./config.js";
import { hashPassword, verifyAgainstDecoy, verifyPassword } from "./password.js";
import {
    createPasswordResetToken,
    createRefreshToken,
    hashRefreshToken,
    signAccessToken,
} from "./tokens.js";

export type AuthErrorCode = "INVALID_CREDENTIALS" | "ACCOUNT_INACTIVE" | "INVALID_REFRESH_TOKEN";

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
}

/** What the router needs: a body to send and a cookie to set. */
export interface IssuedSession {
    body: AuthSessionResponse;
    refreshToken: string;
    refreshExpiresAt: Date;
}

const CREDENTIALS_MESSAGE = "Email or password is incorrect";
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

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
        },
    })) ?? undefined;

/**
 * Mints an access token and stores a fresh refresh token. Pass `replaces` to
 * rotate: the old row is spent in the same transaction, and if something else got
 * there first the whole thing rolls back so no second live token is left behind.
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
            data: { user_id: user.id, token_hash: refresh.hash, expires_at: expiresAt },
        });

        if (replaces === undefined) {
            return;
        }

        const spent = await tx.refresh_tokens.updateMany({
            where: { id: replaces, revoked_at: null },
            data: { revoked_at: new Date(), replaced_by_id: created.id },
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
            accessToken: signAccessToken({ userId: user.id, role: user.role }, config),
            expiresIn: config.accessTokenTtlSeconds,
            user: { id: user.id, name: user.name, email: user.email, role: user.role },
        },
        refreshToken: refresh.token,
        refreshExpiresAt: expiresAt,
    };
};

const revokeEverySession = async (prisma: PrismaClient, userId: number): Promise<void> => {
    await prisma.refresh_tokens.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: new Date() },
    });
};

/**
 * One entry point for all seven roles. Nothing in the request says which role the
 * caller wants, the row decides.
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

    if (!(await verifyPassword(user.password_hash, input.password))) {
        await recordLoginAttempt(prisma, context, {
            user_id: user.id,
            email: input.email,
            success: false,
            failure_reason: "INVALID_CREDENTIALS",
        });
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    // Checked after the password on purpose. Say it out loud first and anyone can
    // find out which accounts are suspended without knowing a single password.
    if (user.status !== "ACTIVE") {
        await recordLoginAttempt(prisma, context, {
            user_id: user.id,
            email: input.email,
            success: false,
            failure_reason: "ACCOUNT_INACTIVE",
        });
        throw new AuthError("ACCOUNT_INACTIVE", 403, "This account is not active");
    }

    const session = await issueSession(prisma, config, user);
    await recordLoginAttempt(prisma, context, {
        user_id: user.id,
        email: input.email,
        success: true,
    });
    return session;
};

/** Hands back a new pair and spends the old one. AUTH-4. */
export const refreshSession = async (
    prisma: PrismaClient,
    config: AuthConfig,
    presented: string,
): Promise<IssuedSession> => {
    const stored = await prisma.refresh_tokens.findUnique({
        where: { token_hash: hashRefreshToken(presented) },
        include: { users: true },
    });

    if (stored === null) {
        throw new AuthError("INVALID_REFRESH_TOKEN", 401, "Refresh token is not valid");
    }

    // A token that was already spent is either a browser retrying or someone using
    // a copy of the cookie, and there is no telling which from here. Drop every
    // session the user has and let them log in again.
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
        select: { id: true },
    });
    if (user === null) return;

    const token = createPasswordResetToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await prisma.$transaction(async (tx) => {
        await tx.password_reset_tokens.updateMany({
            where: { user_id: user.id, used_at: null },
            data: { used_at: new Date() },
        });
        await tx.password_reset_tokens.create({
            data: { user_id: user.id, token_hash: token.hash, expires_at: expiresAt },
        });
    });

    link.searchParams.set("token", token.token);
    const transporter = createTransport({
        host: config.mail.host,
        port: config.mail.port,
        secure: config.mail.port === 465,
        auth: { user: config.mail.user, pass: config.mail.password },
    });
    await transporter.sendMail({
        from: config.mail.from,
        to: email,
        subject: "Reset your HMS password",
        text: `Use this link to reset your password. It expires in 15 minutes:\n\n${link}`,
    });
};

export const resetPassword = async (
    prisma: PrismaClient,
    token: string,
    password: string,
): Promise<void> => {
    const checkedAt = new Date();
    const stored = await prisma.password_reset_tokens.findUnique({
        where: { token_hash: hashRefreshToken(token) },
    });
    if (stored === null || stored.used_at !== null || stored.expires_at <= checkedAt) {
        throw new HttpError(400, "INVALID_RESET_TOKEN", "Reset link is invalid or expired");
    }

    const passwordHash = await hashPassword(password);
    const now = new Date();
    await prisma.$transaction(async (tx) => {
        const spent = await tx.password_reset_tokens.updateMany({
            where: { id: stored.id, used_at: null, expires_at: { gt: now } },
            data: { used_at: now },
        });
        if (spent.count !== 1) {
            throw new HttpError(400, "INVALID_RESET_TOKEN", "Reset link is invalid or expired");
        }
        await tx.users.update({
            where: { id: stored.user_id },
            data: { password_hash: passwordHash },
        });
        await tx.refresh_tokens.updateMany({
            where: { user_id: stored.user_id, revoked_at: null },
            data: { revoked_at: now },
        });
        await tx.password_reset_tokens.updateMany({
            where: { user_id: stored.user_id, used_at: null },
            data: { used_at: now },
        });
    });
};
