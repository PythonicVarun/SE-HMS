import { type AuthSessionResponse, loginRequestSchema, registerRequestSchema } from "@hms/shared";
import { type CookieOptions, type Request, type Response, Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { type AuthConfig, REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from "./config.js";
import { AuthError, type IssuedSession, login, refreshSession, register } from "./service.js";

/**
 * Scoped to /auth so the cookie is not attached to every other API call, and
 * strict because the only thing that ever posts to /auth/refresh is our own app.
 * That does mean the API has to be served same-site as the frontend, through a
 * proxy if it is not already.
 */
const refreshCookie = (config: AuthConfig, expiresAt: Date): CookieOptions => ({
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
});

const sendSession = (res: Response, config: AuthConfig, session: IssuedSession): void => {
    res.cookie(
        REFRESH_COOKIE_NAME,
        session.refreshToken,
        refreshCookie(config, session.refreshExpiresAt),
    );
    res.json(session.body satisfies AuthSessionResponse);
};

export const createAuthRouter = (prisma: PrismaClient, config: AuthConfig): Router => {
    const router = Router();

    router.post("/login", async (req: Request, res: Response): Promise<void> => {
        const parsed = loginRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter an email address and a password");
        }

        sendSession(res, config, await login(prisma, config, parsed.data));
    });

    router.post("/register", async (req: Request, res: Response): Promise<void> => {
        const parsed = registerRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            // The first issue is usually the one the person needs to act on. The
            // fields are simple enough that a second error rarely hides behind it.
            const message = parsed.error.issues[0]?.message ?? "Check the details you entered";
            throw new HttpError(400, "VALIDATION_FAILED", message);
        }

        sendSession(res, config, await register(prisma, config, parsed.data));
    });

    router.post("/refresh", async (req: Request, res: Response): Promise<void> => {
        const presented: unknown = req.cookies?.[REFRESH_COOKIE_NAME];
        if (typeof presented !== "string" || presented.length === 0) {
            throw new AuthError("INVALID_REFRESH_TOKEN", 401, "No refresh token was sent");
        }

        try {
            sendSession(res, config, await refreshSession(prisma, config, presented));
        } catch (error) {
            // The cookie is no good to anyone now, so stop the browser sending it
            // back on every retry. The error still goes on to the handler.
            res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
            throw error;
        }
    });

    return router;
};
