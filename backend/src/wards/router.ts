import {
    admissionResponseSchema,
    bedResponseSchema,
    createAdmissionRequestSchema,
    createBedRequestSchema,
    createWardRequestSchema,
    dischargeAdmissionRequestSchema,
    updateBedRequestSchema,
    updateWardRequestSchema,
    wardResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    createAdmission,
    createBed,
    createWard,
    dischargeAdmission,
    getWard,
    listWards,
    updateBed,
    updateWard,
} from "./service.js";

const parseAdmissionId = (raw: string | string[] | undefined): number => {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const id = Number(value);
    if (value === undefined || !Number.isInteger(id) || id <= 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid admission ID");
    }
    return id;
};

const parseId = (raw: string | string[] | undefined, label: string): number => {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const id = Number(value);
    if (value === undefined || !Number.isSafeInteger(id) || id <= 0) {
        throw new HttpError(400, "VALIDATION_FAILED", `Enter a valid ${label}`);
    }
    return id;
};

export const createWardRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));

    router.get("/", requirePermission("ward", "read"), async (req, res): Promise<void> => {
        const includeBeds = req.query.includeBeds === "true";
        res.json(
            (await listWards(prisma, includeBeds)).map((ward) => wardResponseSchema.parse(ward)),
        );
    });

    router.get("/:wardId", requirePermission("ward", "read"), async (req, res): Promise<void> => {
        res.json(
            wardResponseSchema.parse(
                await getWard(prisma, parseId(req.params.wardId, "ward ID"), true),
            ),
        );
    });

    router.post("/", requirePermission("ward", "write"), async (req, res): Promise<void> => {
        const parsed = createWardRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Check the ward details");
        }
        res.status(201).json(wardResponseSchema.parse(await createWard(prisma, parsed.data)));
    });

    router.patch(
        "/:wardId",
        requirePermission("ward", "write"),
        async (req, res): Promise<void> => {
            const parsed = updateWardRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the ward details");
            }
            res.json(
                wardResponseSchema.parse(
                    await updateWard(prisma, parseId(req.params.wardId, "ward ID"), parsed.data),
                ),
            );
        },
    );

    router.post(
        "/:wardId/beds",
        requirePermission("ward", "write"),
        async (req, res): Promise<void> => {
            const parsed = createBedRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the bed details");
            }
            res.status(201).json(
                bedResponseSchema.parse(
                    await createBed(prisma, parseId(req.params.wardId, "ward ID"), parsed.data),
                ),
            );
        },
    );

    router.patch(
        "/beds/:bedId",
        requirePermission("ward", "write"),
        async (req, res): Promise<void> => {
            const parsed = updateBedRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the bed details");
            }
            res.json(
                bedResponseSchema.parse(
                    await updateBed(prisma, parseId(req.params.bedId, "bed ID"), parsed.data),
                ),
            );
        },
    );

    return router;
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
