import type { HealthResponse, HelloResponse } from "@hms/shared";
import cookieParser from "cookie-parser";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import { createAdminRouter } from "./admin/router.js";
import { loadAppointmentConfig } from "./appointments/config.js";
import { createAppointmentRouter } from "./appointments/router.js";
import type { AuthConfig } from "./auth/config.js";
import { createAuthRouter } from "./auth/router.js";
import { createBillingRouter } from "./billing/router.js";
import { createConsultationRouter } from "./consultations/router.js";
import { createConsultationWorkflowRouter } from "./consultations/workflow.router.js";
import { createDashboardRouter } from "./dashboard/router.js";
import { createDoctorRouter } from "./doctors/router.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { errorHandler, HttpError } from "./http/errors.js";
import { createLabOrderRouter } from "./lab-orders/router.js";
import { createLabTestRouter } from "./lab-tests/router.js";
import { createNotificationRouter } from "./notifications/router.js";
import { createPatientDirectoryRouter } from "./patients/router.js";
import { createPublicRouter } from "./public/router.js";
import { createAdmissionRouter, createWardRouter } from "./wards/router.js";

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

    app.set("trust proxy", 1);
    app.use(express.json());
    app.use(
        async (error: unknown, req: Request, _res: Response, next: NextFunction): Promise<void> => {
            if (req.method !== "POST" || req.path !== "/auth/login") {
                next(error);
                return;
            }

            await prisma.login_attempts.create({
                data: {
                    email:
                        typeof req.body?.email === "string" ? req.body.email.slice(0, 254) : null,
                    success: false,
                    failure_reason: "INVALID_REQUEST",
                    ip_address: req.ip,
                    user_agent: req.get("user-agent")?.slice(0, 1024),
                },
            });
            next(
                error instanceof SyntaxError
                    ? new HttpError(400, "INVALID_JSON", "Request body must be valid JSON")
                    : error,
            );
        },
    );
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
    app.use("/dashboard", createDashboardRouter(prisma, authConfig));
    app.use("/doctors", createDoctorRouter(prisma, authConfig));
    app.use("/notifications", createNotificationRouter(prisma, authConfig));
    app.use("/patients", createPatientDirectoryRouter(prisma, authConfig));
    app.use("/public", createPublicRouter(prisma));
    app.use("/admin", createAdminRouter(prisma, authConfig));
    app.use("/appointments", createAppointmentRouter(prisma, authConfig, loadAppointmentConfig()));
    app.use(createConsultationWorkflowRouter(prisma, authConfig));
    app.use("/consultations", createConsultationRouter(prisma, authConfig));
    app.use("/admissions", createAdmissionRouter(prisma, authConfig));
    app.use("/wards", createWardRouter(prisma, authConfig));
    app.use("/lab-tests", createLabTestRouter(prisma, authConfig));
    app.use("/billing", createBillingRouter(prisma, authConfig));
    app.use("/lab-orders", createLabOrderRouter(prisma, authConfig));

    // Last, or it never sees anything.
    app.use(errorHandler);

    return app;
};
