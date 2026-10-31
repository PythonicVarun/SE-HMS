import {
    createLabOrderRequestSchema,
    enterLabResultsRequestSchema,
    labOrderResponseSchema,
    verifiedLabOrderResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import { recordAuditLog } from "../audit/service.js";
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
            );
            res.status(201).json(labOrderResponseSchema.parse(order));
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
            await recordAuditLog(prisma, {
                actorUserId: res.locals.authenticatedUser.userId,
                action: "LAB_RESULT_READ",
                entityType: "lab_orders",
                entityId: order.id,
                ipAddress: req.ip,
            });
            res.json(verifiedLabOrderResponseSchema.parse(order));
        },
    );

    router.post(
        "/:id/collect",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const orderId = parseId(req.params.id);
            await collectLabSample(prisma, orderId);
            await recordAuditLog(prisma, {
                actorUserId: res.locals.authenticatedUser.userId,
                action: "LAB_SAMPLE_COLLECTED",
                entityType: "lab_orders",
                entityId: orderId,
                ipAddress: req.ip,
            });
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
            const orderId = parseId(req.params.id);
            await enterLabResults(prisma, orderId, input.data);
            await recordAuditLog(prisma, {
                actorUserId: res.locals.authenticatedUser.userId,
                action: "LAB_RESULTS_ENTERED",
                entityType: "lab_orders",
                entityId: orderId,
                ipAddress: req.ip,
            });
            res.sendStatus(204);
        },
    );

    router.post(
        "/:id/verify",
        requirePermission("lab_results", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const orderId = parseId(req.params.id);
            await verifyLabResults(
                prisma,
                authConfig,
                orderId,
                res.locals.authenticatedUser.userId,
            );
            await recordAuditLog(prisma, {
                actorUserId: res.locals.authenticatedUser.userId,
                action: "LAB_RESULTS_VERIFIED",
                entityType: "lab_orders",
                entityId: orderId,
                ipAddress: req.ip,
            });
            res.sendStatus(204);
        },
    );

    return router;
};
