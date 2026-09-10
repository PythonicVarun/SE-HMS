import { generateMrn } from "../modules/patients/mrn.js";
import { hashPassword } from "./password.js";
import type {
    AuthSessionResponse,
    LoginRequest,
    UserRole,
} from "@hms/shared";
import type { PrismaClient, user_status } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import type { AuthConfig } from "./config.js";
import { verifyAgainstDecoy, verifyPassword } from "./password.js";
import { createRefreshToken, hashRefreshToken, signAccessToken } from "./tokens.js";

export type AuthErrorCode =
    | "INVALID_CREDENTIALS"
    | "ACCOUNT_INACTIVE"
    | "INVALID_REFRESH_TOKEN"
    | "EMAIL_ALREADY_EXISTS";
    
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

export interface RegisterPatientInput {
    name: string;
    email: string;
    password: string;
    date_of_birth: Date;
    gender: "MALE" | "FEMALE" | "OTHER";
    blood_group?:
        | "A_POSITIVE"
        | "A_NEGATIVE"
        | "B_POSITIVE"
        | "B_NEGATIVE"
        | "AB_POSITIVE"
        | "AB_NEGATIVE"
        | "O_POSITIVE"
        | "O_NEGATIVE";
    phone?: string;
    address?: string;
    emergency_contact?: string;
    allergies?: string;
    chronic_conditions?: string;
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
        const created = await tx.refreshTokens.create({
            data: { user_id: user.id, token_hash: refresh.hash, expires_at: expiresAt },
        });

        if (replaces === undefined) {
            return;
        }

        const spent = await tx.refreshTokens.updateMany({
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
export const registerPatient = async (
    prisma: PrismaClient,
    input: RegisterPatientInput,
) => {
    const email = input.email.trim().toLowerCase();

    const existingUser = await findUserByEmail(prisma, email);

    if (existingUser !== undefined) {
        throw new AuthError(
            "EMAIL_ALREADY_EXISTS",
            409,
            "An account with this email already exists",
        );
    }

    const passwordHash = await hashPassword(input.password);

    return prisma.$transaction(async (tx: PrismaClient) => {
        /*
         * Create the user account first.
         *
         * The user ID is generated by PostgreSQL.
         */
        const user = await tx.users.create({
            data: {
                name: input.name.trim(),
                email,
                password_hash: passwordHash,
                role: "PATIENT",
                status: "ACTIVE",
            },
        });

        /*
         * patients.mrn is required, but the patient's database ID is
         * generated by PostgreSQL.
         *
         * Therefore create the patient with a temporary unique MRN,
         * obtain the generated patient ID, then replace it with the
         * real MRN.
         *
         * Everything happens inside the same transaction.
         */
        const temporaryMrn = `TEMP-${user.id}-${Date.now()}`;

        const patient = await tx.patients.create({
            data: {
                user_id: user.id,
                mrn: temporaryMrn,
                name: input.name.trim(),
                date_of_birth: input.date_of_birth,
                gender: input.gender,
                blood_group: input.blood_group,
                phone: input.phone?.trim(),
                address: input.address?.trim(),
                emergency_contact: input.emergency_contact?.trim(),
                allergies: input.allergies?.trim(),
                chronic_conditions: input.chronic_conditions?.trim(),
            },
        });

        const mrn = generateMrn(patient.id);

        const updatedPatient = await tx.patients.update({
            where: {
                id: patient.id,
            },
            data: {
                mrn,
            },
        });

        return {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
            patient: updatedPatient,
        };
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
