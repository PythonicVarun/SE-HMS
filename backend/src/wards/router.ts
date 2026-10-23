import {
    admissionResponseSchema,
    createAdmissionRequestSchema,
    dischargeAdmissionRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { createAdmission, dischargeAdmission } from "./service.js";

const parseAdmissionId = (raw: string | string[] | undefined): number => {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const id = Number(value);
    if (value === undefined || !Number.isInteger(id) || id <= 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid admission ID");
    }
    return id;
};

export const createAdmissionRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));
    router.use(requirePermission("admission", "write"));

    router.post("/", async (req: Request, res: Response): Promise<void> => {
        const parsed = createAdmissionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Check the admission details");
        }
        const result = await createAdmission(
            prisma,
            {
                ...parsed.data,
                admitted_at: parsed.data.admitted_at
                    ? new Date(parsed.data.admitted_at)
                    : undefined,
            },
            res.locals.authenticatedUser.userId,
            req.ip,
        );
        res.status(201).json(admissionResponseSchema.parse(result));
    });

    router.post("/:id/discharge", async (req: Request, res: Response): Promise<void> => {
        const admissionId = parseAdmissionId(req.params.id);
        const parsed = dischargeAdmissionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Check the discharge details");
        }
        const result = await dischargeAdmission(
            prisma,
            admissionId,
            parsed.data,
            res.locals.authenticatedUser.userId,
            req.ip,
        );
        res.json(admissionResponseSchema.parse(result));
    });

    return router;
};
