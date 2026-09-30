import { createHash, randomBytes } from "node:crypto";
import { type UserRole, userRoleSchema } from "@hms/shared";
import jwt from "jsonwebtoken";
import type { AuthConfig } from "./config.js";

const ALGORITHM = "HS256";
const REFRESH_TOKEN_BYTES = 32;
const PASSWORD_RESET_TOKEN_BYTES = 32;

export interface AccessTokenClaims {
    userId: number;
    role: UserRole;
}

/**
 * Only the id and the role go in. The token is readable by anyone holding it, and
 * a name or an email in there is a needless thing to leak.
 */
export const signAccessToken = (claims: AccessTokenClaims, config: AuthConfig): string =>
    jwt.sign({ role: claims.role }, config.jwtSecret, {
        algorithm: ALGORITHM,
        subject: String(claims.userId),
        issuer: config.jwtIssuer,
        expiresIn: config.accessTokenTtlSeconds,
    });

/**
 * Throws on anything it does not like: expired, wrong issuer, bad signature.
 * The algorithm is pinned so a token cannot talk us into verifying it some other
 * way. Claims are parsed rather than cast, the payload is attacker-shaped input
 * until it has been through the schema.
 */
export const verifyAccessToken = (token: string, config: AuthConfig): AccessTokenClaims => {
    const payload = jwt.verify(token, config.jwtSecret, {
        algorithms: [ALGORITHM],
        issuer: config.jwtIssuer,
    });

    if (typeof payload === "string" || payload.sub === undefined) {
        throw new jwt.JsonWebTokenError("Access token has no subject");
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId < 1) {
        throw new jwt.JsonWebTokenError("Access token subject is not a user id");
    }

    return { userId, role: userRoleSchema.parse(payload.role) };
};

export interface RefreshToken {
    /** Goes to the browser in the cookie. */
    token: string;
    /** Goes in the database. A stolen dump then buys nobody a session. */
    hash: string;
}

export const hashRefreshToken = (token: string): string =>
    createHash("sha256").update(token).digest("hex");

/**
 * 256 bits of randomness, so there is nothing to guess and no reason to pay for a
 * slow hash the way a password does. sha256 keeps the lookup a plain index hit.
 */
export const createRefreshToken = (): RefreshToken => {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
    return { token, hash: hashRefreshToken(token) };
};

export const createPasswordResetToken = (): RefreshToken => {
    const token = randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString("base64url");
    return { token, hash: hashRefreshToken(token) };
};
