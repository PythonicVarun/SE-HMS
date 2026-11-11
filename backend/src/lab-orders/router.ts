import {
    createLabOrderRequestSchema,
    enterLabResultsRequestSchema,
    labOrderQueueResponseSchema,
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
    listLabOrders,
    listUnverifiedLabOrders,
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

    router.get(
        "/",
        requirePermission("lab_results", "write"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(labOrderQueueResponseSchema.parse(await listUnverifiedLabOrders(prisma)));
        },
    );

    router.post(
        "/consultations/:consultationId",
        requirePermission("lab_order", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const input = createLabOrderRequestSchema.safeParse(req.body);
            if (!input.success)
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Select valid lab tests for this order",
                );
            const order = await createLabOrder(
                prisma,
                res.locals.authenticatedUser.userId,
                parseId(req.params.consultationId),
                input.data,
                req.ip,
            );
            res.status(201).json(labOrderResponseSchema.parse(order));
        },
    );

    router.get(
        "/",
        requirePermission("lab_results", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            const user = res.locals.authenticatedUser;
            if (
                user.role !== "PATIENT" &&
                user.role !== "DOCTOR" &&
                user.role !== "LAB_TECHNICIAN"
            ) {
                throw new HttpError(403, "FORBIDDEN", "This role cannot view lab results");
            }
            const orders = await listLabOrders(prisma, user.userId, user.role);
            res.json(labOrderQueueResponseSchema.parse(orders));
        },
    );

    router.get(
        "/:id",
        requirePermission("lab_results", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const order = await getVerifiedLabOrder(
                prisma,
                parseId(req.params.id),
                res.locals.authenticatedUser.userId,
            );
            res.json(verifiedLabOrderResponseSchema.parse(order));
        },
    );

    router.post(
        "/:id/collect",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await collectLabSample(
                prisma,
                parseId(req.params.id),
                res.locals.authenticatedUser.userId,
                req.ip,
            );
            res.sendStatus(204);
        },
    );

    router.put(
        "/:id/results",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const input = enterLabResultsRequestSchema.safeParse(req.body);
            if (!input.success)
                throw new HttpError(400, "VALIDATION_FAILED", "Check the lab results you entered");
            await enterLabResults(
                prisma,
                parseId(req.params.id),
                input.data,
                res.locals.authenticatedUser.userId,
                req.ip,
            );
            res.sendStatus(204);
        },
    );

    router.post(
        "/:id/verify",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await verifyLabResults(
                prisma,
                authConfig,
                parseId(req.params.id),
                res.locals.authenticatedUser.userId,
                req.ip,
            );
            res.sendStatus(204);
        },
    );

    return router;
};
