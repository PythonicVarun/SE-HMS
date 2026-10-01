const MINUTE_SECONDS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 15 minutes, per AUTH-2. Short enough that a leaked token is close to useless. */
const ACCESS_TOKEN_TTL_SECONDS = 15 * MINUTE_SECONDS;

/** 7 days, per AUTH-4. Rotated on every use, so this is the idle timeout. */
const REFRESH_TOKEN_TTL_MS = 7 * DAY_MS;

/** 32 bytes of entropy is well past guessable, so HS256 has nothing to chew on. */
const MIN_SECRET_LENGTH = 32;

export const REFRESH_COOKIE_NAME = "hms_refresh";
export const REFRESH_COOKIE_PATH = "/auth";

export interface AuthConfig {
    jwtSecret: string;
    jwtIssuer: string;
    accessTokenTtlSeconds: number;
    refreshTokenTtlMs: number;
    /** Off in local dev, because there is no TLS on localhost. */
    cookieSecure: boolean;
    mail:
        | {
              host: string;
              port: number;
              user: string;
              password: string;
              from: string;
              resetUrl: string;
          }
        | undefined;
}

const requireSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (secret === undefined || secret.length < MIN_SECRET_LENGTH) {
        throw new Error(
            `JWT_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters. ` +
                "Generate one with: openssl rand -base64 48",
        );
    }
    return secret;
};

/**
 * Read once at startup so a missing secret kills the process instead of turning
 * up as a 500 on the first login attempt.
 */
export const loadAuthConfig = (): AuthConfig => ({
    jwtSecret: requireSecret(),
    jwtIssuer: process.env.JWT_ISSUER ?? "hms-api",
    accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlMs: REFRESH_TOKEN_TTL_MS,
    cookieSecure: process.env.NODE_ENV === "production",
<<<<<<< HEAD
    mail:
        process.env.SMTP_HOST &&
        process.env.SMTP_PORT &&
        process.env.SMTP_USER &&
        process.env.SMTP_PASSWORD &&
        process.env.MAIL_FROM &&
        process.env.PASSWORD_RESET_URL
            ? {
                  host: process.env.SMTP_HOST,
                  port: Number(process.env.SMTP_PORT),
                  user: process.env.SMTP_USER,
                  password: process.env.SMTP_PASSWORD,
                  from: process.env.MAIL_FROM,
                  resetUrl: process.env.PASSWORD_RESET_URL,
              }
            : undefined,
});
=======
    frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:5173",
});
>>>>>>> main
