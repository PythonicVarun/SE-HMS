import {
    createLabOrderRequestSchema,
    enterLabResultsRequestSchema,
    labOrderResponseSchema,
    verifiedLabOrderResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    collectLabSample,
    enterLabResults,
    getVerifiedLabOrder,
    verifyLabResults,
} from "./results.service.js";
import { createLabOrder } from "./service.js";

const parseId = (raw: string | string[] | undefined): number => {
    const id = Number(Array.isArray(raw) ? raw[0] : raw);
    if (!Number.isInteger(id) || id <= 0)
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid lab order ID");
    return id;
};

export const createLabOrderRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));

    router.post(
        "/consultations/:consultationId",
        requirePermission("lab_order", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = createLabOrderRequestSchema.safeParse(req.body);
            if (!parsed.success)
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Select valid lab tests for this order",
                );
            const result = await createLabOrder(
                prisma,
                res.locals.authenticatedUser.userId,
                parseId(req.params.consultationId),
                parsed.data,
            );
            res.status(201).json(labOrderResponseSchema.parse(result));
        },
    );

    router.get(
        "/:id",
        requirePermission("lab_results", "read"),
        async (req: Request, res: Response): Promise<void> => {
            res.json(
                verifiedLabOrderResponseSchema.parse(
                    await getVerifiedLabOrder(
                        prisma,
                        parseId(req.params.id),
                        res.locals.authenticatedUser.userId,
                    ),
                ),
            );
        },
    );

    router.post(
        "/:id/collect",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await collectLabSample(prisma, parseId(req.params.id));
            res.sendStatus(204);
        },
    );

    router.put(
        "/:id/results",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = enterLabResultsRequestSchema.safeParse(req.body);
            if (!parsed.success)
                throw new HttpError(400, "VALIDATION_FAILED", "Check the lab results you entered");
            await enterLabResults(prisma, parseId(req.params.id), parsed.data);
            res.sendStatus(204);
        },
    );

    router.post(
        "/:id/verify",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await verifyLabResults(
                prisma,
                parseId(req.params.id),
                res.locals.authenticatedUser.userId,
            );
            res.sendStatus(204);
        },
    );

    return router;
};
