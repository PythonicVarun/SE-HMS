import { type AuthSessionResponse, loginRequestSchema } from "@hms/shared";
import { type CookieOptions, type Request, type Response, Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { type AuthConfig, REFRESH_COOKIE_NAME, REFRESH_COOKIE_PATH } from "./config.js";
import {
    AuthError,
    type IssuedSession,
    login,
    refreshSession,
    registerPatient,
} from "./service.js";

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
    router.post("/register", async (req: Request, res: Response): Promise<void> => {
        const {
            name,
            email,
            password,
            date_of_birth,
            gender,
            blood_group,
            phone,
            address,
            emergency_contact,
            allergies,
            chronic_conditions,
        } = req.body;

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            typeof password !== "string" ||
            typeof date_of_birth !== "string" ||
            typeof gender !== "string"
        ) {
            throw new HttpError(
                400,
                "VALIDATION_FAILED",
                "Name, email, password, date of birth and gender are required",
            );
        }

        if (name.trim().length < 2) {
            throw new HttpError(
                400,
                "VALIDATION_FAILED",
                "Name must contain at least 2 characters",
            );
        }

        if (!/^\S+@\S+\.\S+$/.test(email)) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid email address");
        }

        if (password.length < 8) {
            throw new HttpError(400, "VALIDATION_FAILED", "Password must be at least 8 characters");
        }

        const dateOfBirth = new Date(date_of_birth);

        if (Number.isNaN(dateOfBirth.getTime())) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid date of birth");
        }

        if (!["MALE", "FEMALE", "OTHER"].includes(gender)) {
            throw new HttpError(400, "VALIDATION_FAILED", "Invalid gender");
        }

        const result = await registerPatient(prisma, {
            name,
            email,
            password,
            date_of_birth: dateOfBirth,
            gender: gender as "MALE" | "FEMALE" | "OTHER",
            blood_group,
            phone,
            address,
            emergency_contact,
            allergies,
            chronic_conditions,
        });

        res.status(201).json({
            message: "Patient registered successfully",
            patient: {
                id: result.patient.id,
                mrn: result.patient.mrn,
                name: result.patient.name,
                date_of_birth: result.patient.date_of_birth,
                gender: result.patient.gender,
            },
            user: result.user,
        });
    });
    router.post("/login", async (req: Request, res: Response): Promise<void> => {
        const parsed = loginRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Enter an email address and a password");
        }

        sendSession(res, config, await login(prisma, config, parsed.data));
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
