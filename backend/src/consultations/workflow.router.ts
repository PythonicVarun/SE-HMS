import {
    completeConsultationResponseSchema,
    consultationRequestSchema,
    consultationResponseSchema,
    consultationWorklistResponseSchema,
    updateConsultationRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    completeConsultation,
    getDoctorConsultationWorklist,
    openConsultation,
    updateConsultation,
} from "./service.js";

const pathId = (value: string | string[] | undefined): number => {
    if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid record ID");
    }
    const id = Number(value);
    if (!Number.isSafeInteger(id)) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid record ID");
    }
    return id;
};

export const createConsultationWorkflowRouter = (
    prisma: PrismaClient,
    authConfig: AuthConfig,
): Router => {
    const router = Router();

    router.post(
        "/appointments/:appointmentId/consultation",
        requireAuthentication(prisma, authConfig),
        requirePermission("medical_record", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = consultationRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the consultation details");
            }
            res.status(201).json(
                consultationResponseSchema.parse(
                    await openConsultation(
                        prisma,
                        pathId(req.params.appointmentId),
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                        req.ip,
                    ),
                ),
            );
        },
    );

    router.get(
        "/appointments",
        requireAuthentication(prisma, authConfig),
        requirePermission("medical_record", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(
                consultationWorklistResponseSchema.parse(
                    await getDoctorConsultationWorklist(
                        prisma,
                        res.locals.authenticatedUser.userId,
                    ),
                ),
            );
        },
    );

    router.post(
        "/consultations/:consultationId/complete",
        requireAuthentication(prisma, authConfig),
        requirePermission("medical_record", "write"),
        async (req: Request, res: Response): Promise<void> => {
            res.json(
                completeConsultationResponseSchema.parse(
                    await completeConsultation(
                        prisma,
                        pathId(req.params.consultationId),
                        res.locals.authenticatedUser.userId,
                        req.ip,
                    ),
                ),
            );
        },
    );

    router.patch(
        "/consultations/:consultationId",
        requireAuthentication(prisma, authConfig),
        requirePermission("medical_record", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = updateConsultationRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the consultation details");
            }
            res.json(
                consultationResponseSchema.parse(
                    await updateConsultation(
                        prisma,
                        pathId(req.params.consultationId),
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                        req.ip,
                    ),
                ),
            );
        },
    );

    return router;
};
