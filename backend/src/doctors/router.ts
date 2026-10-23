import {
    doctorAvailabilityListResponseSchema,
    doctorAvailabilityRequestSchema,
    doctorAvailabilityResponseSchema,
    doctorLeaveCreateResponseSchema,
    doctorLeaveListResponseSchema,
    doctorLeaveRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    listDoctorAvailability,
    listDoctorLeave,
    recordDoctorLeave,
    removeDoctorAvailability,
    saveDoctorAvailability,
} from "./scheduling.service.js";

const availabilityId = (value: string | string[] | undefined): number => {
    if (typeof value !== "string") {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid availability ID");
    }

    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid availability ID");
    }
    return id;
};

export const createDoctorRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));

    router.get(
        "/me/availability",
        requirePermission("doctor_schedule", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(
                doctorAvailabilityListResponseSchema.parse({
                    availability: await listDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                    ),
                }),
            );
        },
    );

    router.post(
        "/me/availability",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorAvailabilityRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the availability details");
            }

            res.status(201).json(
                doctorAvailabilityResponseSchema.parse(
                    await saveDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                    ),
                ),
            );
        },
    );

    router.put(
        "/me/availability/:availabilityId",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorAvailabilityRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the availability details");
            }

            res.json(
                doctorAvailabilityResponseSchema.parse(
                    await saveDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                        availabilityId(req.params.availabilityId),
                    ),
                ),
            );
        },
    );

    router.delete(
        "/me/availability/:availabilityId",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await removeDoctorAvailability(
                prisma,
                res.locals.authenticatedUser.userId,
                availabilityId(req.params.availabilityId),
            );
            res.sendStatus(204);
        },
    );

    router.get(
        "/me/leave",
        requirePermission("doctor_schedule", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(
                doctorLeaveListResponseSchema.parse({
                    leave: await listDoctorLeave(prisma, res.locals.authenticatedUser.userId),
                }),
            );
        },
    );

    router.post(
        "/me/leave",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorLeaveRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the leave dates");
            }

            res.status(201).json(
                doctorLeaveCreateResponseSchema.parse(
                    await recordDoctorLeave(
                        prisma,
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
