import type { HealthResponse, HelloResponse } from "@hms/shared";
import cookieParser from "cookie-parser";
import express, { type Express, type Request, type Response } from "express";
import { createAdminRouter } from "./admin/router.js";
import { createAppointmentRouter } from "./appointments/router.js";
import type { AuthConfig } from "./auth/config.js";
import { createAuthRouter } from "./auth/router.js";
import { createConsultationRouter } from "./consultations/router.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { errorHandler } from "./http/errors.js";
import { createPatientDirectoryRouter } from "./patients/router.js";

/** Passed in rather than imported, so a test can hand over its own. */
export interface AppDependencies {
    prisma: PrismaClient;
    authConfig: AuthConfig;
}

/**
 * Builds the Express application without starting a server.
 */
export const createApp = ({ prisma, authConfig }: AppDependencies): Express => {
    const app = express();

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

    app.use("/auth", createAuthRouter(prisma, authConfig));
    app.use("/patients", createPatientDirectoryRouter(prisma, authConfig));
    app.use("/admin", createAdminRouter(prisma, authConfig));
    app.use("/consultations", createConsultationRouter(prisma, authConfig));
    app.use("/appointments", createAppointmentRouter(prisma, authConfig));

    // Last, or it never sees anything.
    app.use(errorHandler);

    return app;
};
