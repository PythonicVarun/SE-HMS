import {
    type AuthSessionResponse,
    loginRequestSchema,
    passwordResetConfirmSchema,
    passwordResetRequestSchema,
    registerRequestSchema,
} from "@hms/shared";
import { type CookieOptions, type Request, type Response, Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { type AuthConfig, REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from "./config.js";
import { requireAuthentication } from "./middleware.js";
import {
    AuthError,
    type IssuedSession,
    type LoginAttemptContext,
    login,
    logout,
    refreshSession,
    register,
    requestPasswordReset,
    resetPassword,
} from "./service.js";
import { getCachedUser, setCachedUser } from "./user-cache.js";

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
        const attemptContext: LoginAttemptContext = {
            ipAddress: req.ip,
            userAgent: req.get("user-agent")?.slice(0, 1024),
        };
        const parsed = loginRequestSchema.safeParse(req.body);

        if (!parsed.success) {
            const email =
                typeof req.body?.email === "string" ? req.body.email.slice(0, 254) : undefined;
            await prisma.login_attempts.create({
                data: {
                    email,
                    success: false,
                    failure_reason: "INVALID_REQUEST",
                    ip_address: attemptContext.ipAddress,
                    user_agent: attemptContext.userAgent,
                },
            });
            throw new HttpError(400, "VALIDATION_FAILED", "Enter an email address and a password");
        }

        sendSession(res, config, await login(prisma, config, parsed.data, attemptContext));
    });

    router.post("/register", async (req: Request, res: Response): Promise<void> => {
        const parsed = registerRequestSchema.safeParse(req.body);

        if (!parsed.success) {
            const message = parsed.error.issues[0]?.message ?? "Check the details you entered";

            throw new HttpError(400, "VALIDATION_FAILED", message);
        }

        sendSession(res, config, await register(prisma, config, parsed.data, req.ip));
    });

    router.post("/refresh", async (req: Request, res: Response): Promise<void> => {
        const presented: unknown = req.cookies?.[REFRESH_COOKIE_NAME];

        if (typeof presented !== "string" || presented.length === 0) {
            throw new AuthError("INVALID_REFRESH_TOKEN", 401, "No refresh token was sent");
        }

        try {
            sendSession(res, config, await refreshSession(prisma, config, presented));
        } catch (error) {
            res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });

            throw error;
        }
    });

    router.post("/logout", async (req: Request, res: Response): Promise<void> => {
        const presented: unknown = req.cookies?.[REFRESH_COOKIE_NAME];

        if (typeof presented === "string" && presented.length > 0) {
            await logout(prisma, presented);
        }

        res.clearCookie(REFRESH_COOKIE_NAME, { path: REFRESH_COOKIE_PATH });
        res.sendStatus(204);
    });

    router.get(
        "/check",
        requireAuthentication(prisma, config),
        (_req: Request, res: Response): void => {
            res.sendStatus(204);
        },
    );

    router.post("/password-reset/request", async (req: Request, res: Response): Promise<void> => {
        const parsed = passwordResetRequestSchema.safeParse(req.body);

        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid email address");
        }

        await requestPasswordReset(prisma, config, parsed.data.email);

        res.sendStatus(202);
    });

    router.post("/password-reset/confirm", async (req: Request, res: Response): Promise<void> => {
        const parsed = passwordResetConfirmSchema.safeParse(req.body);

        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter a reset token and a new password");
        }

        await resetPassword(prisma, parsed.data.token, parsed.data.password);

        res.sendStatus(204);
    });

    router.get(
        "/me",
        requireAuthentication(prisma, config),
        async (_req: Request, res: Response): Promise<void> => {
            const { userId } = res.locals.authenticatedUser;
            const cachedUser = await getCachedUser(userId);

            if (cachedUser?.name !== undefined && cachedUser.email !== undefined) {
                res.json({
                    user: {
                        id: userId,
                        name: cachedUser.name,
                        email: cachedUser.email,
                        role: cachedUser.role,
                    },
                });
                return;
            }

            const user = await prisma.users.findUnique({
                where: { id: userId },
                select: { id: true, name: true, email: true, role: true, status: true },
            });

            if (user === null) {
                throw new HttpError(404, "NOT_FOUND", "Account not found");
            }

            await setCachedUser(userId, user);

            res.json({ user });
        },
    );

    return router;
};
