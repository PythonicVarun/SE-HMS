import {
    amendmentResponseSchema,
    consultationDetailResponseSchema,
    createAmendmentRequestSchema,
    createLabOrderRequestSchema,
    createPrescriptionRequestSchema,
    labOrderResponseSchema,
    patientClinicalHistoryResponseSchema,
    prescriptionResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import { recordAuditLog } from "../audit/service.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { createLabOrder } from "../lab-orders/service.js";
import {
    createAmendment,
    createPrescription,
    getConsultationDetail,
    getPatientClinicalHistory,
} from "./service.js";

/** Parses and validates a consultation ID from a route parameter. */
const parseConsultationId = (raw: string | string[] | undefined): number => {
    const rawStr = Array.isArray(raw) ? raw[0] : raw;
    if (typeof rawStr !== "string" || rawStr.length === 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid consultation ID");
    }
    const id = Number(rawStr);
    if (!Number.isInteger(id) || id <= 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid consultation ID");
    }
    return id;
};

export const createConsultationRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    // GET /consultations/:id — consultation with prescription + amendments
    router.get(
        "/:id",
        requirePermission("medical_record", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const consultationId = parseConsultationId(req.params.id);
            const { userId } = res.locals.authenticatedUser;

            const result = consultationDetailResponseSchema.parse(
                await getConsultationDetail(prisma, userId, consultationId),
            );
            await recordAuditLog(prisma, {
                actorUserId: userId,
                action: "MEDICAL_RECORD_READ",
                entityType: "consultations",
                entityId: consultationId,
                ipAddress: req.ip,
            });
            res.json(result);
        },
    );

    // GET /consultations/:id/history — previous clinical history (FR-CON-4)
    const historyHandler = async (req: Request, res: Response): Promise<void> => {
        const consultationId = parseConsultationId(req.params.id);
        const { userId } = res.locals.authenticatedUser;

        const result = patientClinicalHistoryResponseSchema.parse(
            await getPatientClinicalHistory(prisma, userId, consultationId),
        );
        await recordAuditLog(prisma, {
            actorUserId: userId,
            action: "MEDICAL_HISTORY_READ",
            entityType: "consultations",
            entityId: consultationId,
            ipAddress: req.ip,
        });
        res.json(result);
    };

    router.get("/:id/history", requirePermission("medical_record", "read"), historyHandler);

    // POST /consultations/:id/prescriptions — attach prescription (FR-CON-3)
    const prescriptionHandler = async (req: Request, res: Response): Promise<void> => {
        const consultationId = parseConsultationId(req.params.id);
        const { userId } = res.locals.authenticatedUser;
        const parsed = createPrescriptionRequestSchema.safeParse(req.body);

        if (!parsed.success) {
            throw new HttpError(
                400,
                "VALIDATION_FAILED",
                "Check the prescription details you entered",
            );
        }

        const result = prescriptionResponseSchema.parse(
            await createPrescription(prisma, userId, consultationId, parsed.data),
        );
        await recordAuditLog(prisma, {
            actorUserId: userId,
            action: "PRESCRIPTION_CREATED",
            entityType: "consultations",
            entityId: consultationId,
            ipAddress: req.ip,
        });
        res.status(201).json(result);
    };

    router.post(
        "/:id/prescriptions",
        requirePermission("prescription", "write"),
        prescriptionHandler,
    );

    // POST /consultations/:id/amendments — append amendment (FR-CON-6)
    router.post(
        "/:id/amendments",
        requirePermission("medical_record", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const consultationId = parseConsultationId(req.params.id);
            const { userId } = res.locals.authenticatedUser;
            const parsed = createAmendmentRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Enter the amendment text");
            }

            const result = amendmentResponseSchema.parse(
                await createAmendment(prisma, userId, consultationId, parsed.data.text),
            );
            await recordAuditLog(prisma, {
                actorUserId: userId,
                action: "MEDICAL_RECORD_AMENDED",
                entityType: "consultations",
                entityId: consultationId,
                ipAddress: req.ip,
            });
            res.status(201).json(result);
        },
    );

    // POST /consultations/:id/lab-orders — order lab tests (FR-LAB-2)
    router.post(
        "/:id/lab-orders",
        requirePermission("medical_record", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const consultationId = parseConsultationId(req.params.id);
            const { userId } = res.locals.authenticatedUser;
            const parsed = createLabOrderRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Check the lab order details you entered",
                );
            }

            const result = labOrderResponseSchema.parse(
                await createLabOrder(prisma, userId, consultationId, parsed.data),
            );
            await recordAuditLog(prisma, {
                actorUserId: userId,
                action: "LAB_ORDER_CREATED",
                entityType: "lab_orders",
                entityId: result.id,
                ipAddress: req.ip,
            });
            res.status(201).json(result);
        },
    );

    return router;
};
