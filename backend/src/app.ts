import type { HealthResponse, HelloResponse } from "@hms/shared";
import cookieParser from "cookie-parser";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import type { AuthConfig } from "./auth/config.js";
import { createPasswordResetMailer } from "./auth/mailer.js";
import { createAuthRouter } from "./auth/router.js";
import type { PasswordResetMailer } from "./auth/service.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { errorHandler } from "./http/errors.js";

/** Passed in rather than imported, so a test can hand over its own. */
export interface AppDependencies {
    prisma: PrismaClient;
    authConfig: AuthConfig;
    passwordResetMailer?: PasswordResetMailer;
}

const defaultCorsOrigins = new Set(["http://localhost:5173", "http://localhost:5174"]);

const getCorsOrigins = (): Set<string> => {
    const configuredOrigins = process.env.CORS_ORIGINS?.split(",")
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0);

    return configuredOrigins === undefined ? defaultCorsOrigins : new Set(configuredOrigins);
};

const corsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    const origin = req.header("Origin");
    const allowedOrigins = getCorsOrigins();

    if (origin !== undefined && allowedOrigins.has(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Vary", "Origin");
    }

    if (req.method === "OPTIONS") {
        if (origin === undefined || allowedOrigins.has(origin)) {
            res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
            res.status(204).end();
            return;
        }

        res.status(403).end();
        return;
    }

    next();
};

/**
 * Builds the Express application without starting a server.
 */
export const createApp = ({
    prisma,
    authConfig,
    passwordResetMailer = createPasswordResetMailer(),
}: AppDependencies): Express => {
    const app = express();

    app.use(corsMiddleware);
    app.use(express.json());
    app.use(cookieParser());

    app.get("/", (_req: Request, res: Response): void => {
        res.json({
            service: "hms-api",
            message: "Hello from the HMS API",
        } satisfies HelloResponse);
    });

    app.get("/health", (_req: Request, res: Response): void => {
        res.json({ status: "ok", uptime: process.uptime() } satisfies HealthResponse);
    });

    app.use("/auth", createAuthRouter(prisma, authConfig, passwordResetMailer));

    // Last, or it never sees anything.
    app.use(errorHandler);

    return app;
};
