import {
    createLabTestRequestSchema,
    labTestListResponseSchema,
    labTestResponseSchema,
    updateLabTestRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    createLabTest,
    deactivateLabTest,
    getLabTest,
    listLabTests,
    updateLabTest,
} from "./service.js";

/** Parses and validates a lab test ID from a route parameter. */
const parseLabTestId = (raw: string | string[] | undefined): number => {
    const rawStr = Array.isArray(raw) ? raw[0] : raw;
    if (typeof rawStr !== "string" || rawStr.length === 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid lab test ID");
    }
    const id = Number(rawStr);
    if (!Number.isInteger(id) || id <= 0) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid lab test ID");
    }
    return id;
};

export const createLabTestRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    // GET /lab-tests — list active catalogue entries (any authenticated user with account read)
    router.get(
        "/",
        requirePermission("lab_catalogue", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            const result = labTestListResponseSchema.parse(await listLabTests(prisma));
            res.json(result);
        },
    );

    // GET /lab-tests/:id — get a single catalogue entry
    router.get(
        "/:id",
        requirePermission("lab_catalogue", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const testId = parseLabTestId(req.params.id);
            const result = labTestResponseSchema.parse(await getLabTest(prisma, testId));
            res.json(result);
        },
    );

    // POST /lab-tests — create catalogue entry (Admin only)
    router.post(
        "/",
        requirePermission("lab_catalogue", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = createLabTestRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Check the lab test details you entered",
                );
            }

            const result = labTestResponseSchema.parse(
                await createLabTest(
                    prisma,
                    parsed.data,
                    res.locals.authenticatedUser.userId,
                    req.ip,
                ),
            );
            res.status(201).json(result);
        },
    );

    // PATCH /lab-tests/:id — update catalogue entry (Admin only)
    router.patch(
        "/:id",
        requirePermission("lab_catalogue", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const testId = parseLabTestId(req.params.id);
            const parsed = updateLabTestRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Check the lab test details you entered",
                );
            }

            const result = labTestResponseSchema.parse(
                await updateLabTest(
                    prisma,
                    testId,
                    parsed.data,
                    res.locals.authenticatedUser.userId,
                    req.ip,
                ),
            );
            res.json(result);
        },
    );

    // DELETE /lab-tests/:id — deactivate (soft delete) catalogue entry (Admin only)
    router.delete(
        "/:id",
        requirePermission("lab_catalogue", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const testId = parseLabTestId(req.params.id);
            await deactivateLabTest(prisma, testId, res.locals.authenticatedUser.userId, req.ip);
            res.sendStatus(204);
        },
    );

    return router;
};
