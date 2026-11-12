import {
    invoiceResponseSchema,
    postChargeRequestSchema,
    postSourceChargeRequestSchema,
    recordPaymentRequestSchema,
    unbilledLabChargesResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    cancelInvoice,
    getOrCreateEncounterInvoice,
    issueInvoice,
    listUnbilledLabCharges,
    postBedCharge,
    postConsultationCharge,
    postLabCharge,
    recordPayment,
    validateEncounterAccess,
} from "./service.js";

export const createBillingRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));
    router.use(requirePermission("billing", "write"));

    router.get("/lab-charges/unbilled", async (_req: Request, res: Response): Promise<void> => {
        res.json(unbilledLabChargesResponseSchema.parse(await listUnbilledLabCharges(prisma)));
    });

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
                await getOrCreateEncounterInvoice(
                    prisma,
                    parsed.data.encounter_id,
                    res.locals.authenticatedUser.userId,
                    req.ip,
                ),
            ),
        );
    });

    const post =
        (
            handler: (
                prisma: PrismaClient,
                encounterId: number,
                sourceId: number,
                actorUserId: number,
                ipAddress?: string,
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
                    await handler(
                        prisma,
                        parsed.data.encounter_id,
                        parsed.data.source_id,
                        res.locals.authenticatedUser.userId,
                        req.ip,
                    ),
                ),
            );
        };

    router.post("/charges/consultation", post(postConsultationCharge));
    router.post("/charges/lab-test", post(postLabCharge));
    router.post("/charges/bed", post(postBedCharge));

    const invoiceId = (raw: string | string[] | undefined): number => {
        const value = Array.isArray(raw) ? raw[0] : raw;
        const id = Number(value);
        if (
            typeof value !== "string" ||
            value.length === 0 ||
            !Number.isSafeInteger(id) ||
            id <= 0
        ) {
            throw new HttpError(400, "VALIDATION_FAILED", "Provide a valid invoice ID");
        }
        return id;
    };

    router.post(
        "/invoices/:invoiceId/issue",
        async (req: Request, res: Response): Promise<void> => {
            res.json(
                invoiceResponseSchema.parse(
                    await issueInvoice(
                        prisma,
                        invoiceId(req.params.invoiceId),
                        res.locals.authenticatedUser.userId,
                        req.ip,
                    ),
                ),
            );
        },
    );

    router.post(
        "/invoices/:invoiceId/cancel",
        async (req: Request, res: Response): Promise<void> => {
            res.json(
                invoiceResponseSchema.parse(
                    await cancelInvoice(
                        prisma,
                        invoiceId(req.params.invoiceId),
                        res.locals.authenticatedUser.userId,
                        req.ip,
                    ),
                ),
            );
        },
    );

    router.post(
        "/invoices/:invoiceId/payments",
        async (req: Request, res: Response): Promise<void> => {
            const parsed = recordPaymentRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Provide a valid payment amount, method, and reference",
                );
            }
            res.status(201).json(
                invoiceResponseSchema.parse(
                    await recordPayment(
                        prisma,
                        invoiceId(req.params.invoiceId),
                        {
                            amountMinor: BigInt(parsed.data.amount_minor),
                            method: parsed.data.method,
                            reference: parsed.data.reference,
                        },
                        res.locals.authenticatedUser.userId,
                        req.ip,
                    ),
                ),
            );
        },
    );
    return router;
};
