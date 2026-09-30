import { createHash, randomBytes } from "node:crypto";
import type {
    AuthSessionResponse,
    LoginRequest,
    ResetPasswordRequest,
    UserRole,
} from "@hms/shared";
import type { PrismaClient, user_status } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import type { AuthConfig } from "./config.js";
import { hashPassword, verifyAgainstDecoy, verifyPassword } from "./password.js";
import { createPasswordResetEmail } from "./password-reset-email.js";
import { createRefreshToken, hashRefreshToken, signAccessToken } from "./tokens.js";

export type AuthErrorCode =
    | "INVALID_CREDENTIALS"
    | "ACCOUNT_INACTIVE"
    | "INVALID_REFRESH_TOKEN"
    | "INVALID_RESET_TOKEN";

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

/**
 * The unique index on users is `LOWER(email)`, so the lookup has to be written the
 * same way or Postgres skips it and scans the table. Zod has already lowercased
 * what comes in.
 */
const findUserByEmail = async (
    prisma: PrismaClient,
    email: string,
): Promise<StoredUser | undefined> => {
    const rows = await prisma.$queryRaw<StoredUser[]>`
        SELECT id, name, email, role, status, password_hash
        FROM users
        WHERE LOWER(email) = ${email}
        LIMIT 1
    `;
    return rows[0];
};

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
): Promise<IssuedSession> => {
    const user = await findUserByEmail(prisma, input.email);

    if (user === undefined) {
        await verifyAgainstDecoy(input.password);
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    if (!(await verifyPassword(user.password_hash, input.password))) {
        throw new AuthError("INVALID_CREDENTIALS", 401, CREDENTIALS_MESSAGE);
    }

    // Checked after the password on purpose. Say it out loud first and anyone can
    // find out which accounts are suspended without knowing a single password.
    if (user.status !== "ACTIVE") {
        throw new AuthError("ACCOUNT_INACTIVE", 403, "This account is not active");
    }

    return issueSession(prisma, config, user);
};

const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_TOKEN_BYTES = 32;
const hashResetToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export interface PasswordResetMailer {
    send(input: {
        recipientEmail: string;
        subject: string;
        text: string;
        html: string;
    }): Promise<void>;
}

export const requestPasswordReset = async (
    prisma: PrismaClient,
    config: AuthConfig,
    mailer: PasswordResetMailer,
    email: string,
): Promise<void> => {
    const rows = await prisma.$queryRaw<Array<{ id: number; name: string; email: string }>>`
        SELECT id, name, email FROM users WHERE LOWER(email) = ${email} LIMIT 1
    `;
    const user = rows[0];
    if (user === undefined) return;

    const token = randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString("base64url");
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
    await prisma.$transaction(async (tx) => {
        await tx.password_reset_tokens.updateMany({
            where: { user_id: user.id, used_at: null },
            data: { used_at: new Date() },
        });
        await tx.password_reset_tokens.create({
            data: { user_id: user.id, token_hash: hashResetToken(token), expires_at: expiresAt },
        });
    });
    const resetUrl = new URL("/reset-password", config.frontendUrl);
    resetUrl.searchParams.set("token", token);
    const emailContent = createPasswordResetEmail({
        recipientName: user.name,
        resetUrl: resetUrl.toString(),
        expiresInMinutes: 30,
    });
    await mailer.send({ recipientEmail: user.email, ...emailContent });
};

export const resetPassword = async (
    prisma: PrismaClient,
    input: ResetPasswordRequest,
): Promise<void> => {
    const tokenHash = hashResetToken(input.token);
    const passwordHash = await hashPassword(input.password);
    await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<Array<{ id: number; user_id: number }>>`
            SELECT id, user_id FROM password_reset_tokens
            WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > NOW()
            FOR UPDATE
        `;
        const token = rows[0];
        if (token === undefined) {
            throw new AuthError(
                "INVALID_RESET_TOKEN",
                400,
                "This password reset link is invalid or expired",
            );
        }
        await tx.users.update({
            where: { id: token.user_id },
            data: { password_hash: passwordHash },
        });
        await tx.password_reset_tokens.update({
            where: { id: token.id },
            data: { used_at: new Date() },
        });
        await tx.refresh_tokens.updateMany({
            where: { user_id: token.user_id, revoked_at: null },
            data: { revoked_at: new Date() },
        });
    });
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
