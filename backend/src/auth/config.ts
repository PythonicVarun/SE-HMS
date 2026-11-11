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

export type MailConfig =
    | {
          transport: "smtp";
          host: string;
          port: number;
          user: string;
          password: string;
          from: string;
          resetUrl: string;
      }
    | {
          transport: "proxy";
          proxyUrl: string;
          proxyKey: string;
          from: string;
          resetUrl: string;
      };

export interface AuthConfig {
    jwtSecret: string;
    jwtIssuer: string;
    accessTokenTtlSeconds: number;
    refreshTokenTtlMs: number;
    /** Off in local dev, because there is no TLS on localhost. */
    cookieSecure: boolean;
    mail: MailConfig | undefined;
}

const requireSecret = (): string => {
    const secret = process.env.JWT_SECRET;
    if (secret === undefined || secret.length < MIN_SECRET_LENGTH) {
        // console.log(secret?.length);
        throw new Error(
            `JWT_SECRET must be set and at least ${MIN_SECRET_LENGTH} characters. ` +
                "Generate one with: openssl rand -base64 48",
        );
    }
    return secret;
};

const loadMailConfig = (): MailConfig | undefined => {
    const env = process.env;
    const transport = env.MAIL_TRANSPORT ?? "smtp";

    if (transport !== "smtp" && transport !== "proxy") {
        throw new Error(`MAIL_TRANSPORT must be "smtp" or "proxy", got "${transport}"`);
    }
    if (!env.MAIL_FROM || !env.PASSWORD_RESET_URL) {
        return undefined;
    }

    if (transport === "proxy") {
        if (!env.MAIL_PROXY_URL || !env.MAIL_PROXY_KEY) {
            return undefined;
        }
        return {
            transport: "proxy",
            proxyUrl: env.MAIL_PROXY_URL,
            proxyKey: env.MAIL_PROXY_KEY,
            from: env.MAIL_FROM,
            resetUrl: env.PASSWORD_RESET_URL,
        };
    }

    if (!env.SMTP_HOST || !env.SMTP_PORT || !env.SMTP_USER || !env.SMTP_PASSWORD) {
        return undefined;
    }
    return {
        transport: "smtp",
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT),
        user: env.SMTP_USER,
        password: env.SMTP_PASSWORD,
        from: env.MAIL_FROM,
        resetUrl: env.PASSWORD_RESET_URL,
    };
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
    mail: loadMailConfig(),
});
