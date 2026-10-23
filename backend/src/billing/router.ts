import {
    invoiceResponseSchema,
    postChargeRequestSchema,
    postSourceChargeRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    getOrCreateEncounterInvoice,
    postBedCharge,
    postConsultationCharge,
    postLabCharge,
    validateEncounterAccess,
} from "./service.js";

export const createBillingRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));
    router.use(requirePermission("billing", "write"));

    router.post("/invoices", async (req: Request, res: Response): Promise<void> => {
        const parsed = postChargeRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Provide a valid encounter_id");
        }
        await validateEncounterAccess(
            prisma,
            res.locals.authenticatedUser,
            parsed.data.encounter_id,
        );
        res.status(201).json(
            invoiceResponseSchema.parse(
                await getOrCreateEncounterInvoice(prisma, parsed.data.encounter_id),
            ),
        );
    });

    const post =
        (
            handler: (
                prisma: PrismaClient,
                encounterId: number,
                sourceId: number,
            ) => Promise<unknown>,
        ) =>
        async (req: Request, res: Response): Promise<void> => {
            const parsed = postSourceChargeRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Provide valid encounter_id and source_id",
                );
            }
            await validateEncounterAccess(
                prisma,
                res.locals.authenticatedUser,
                parsed.data.encounter_id,
            );
            res.status(201).json(
                invoiceResponseSchema.parse(
                    await handler(prisma, parsed.data.encounter_id, parsed.data.source_id),
                ),
            );
        };

    router.post("/charges/consultation", post(postConsultationCharge));
    router.post("/charges/lab-test", post(postLabCharge));
    router.post("/charges/bed", post(postBedCharge));
    return router;
};
