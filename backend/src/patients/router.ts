import {
    patientListQuerySchema,
    patientListResponseSchema,
    patientProfileResponseSchema,
    userRoleSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requireRole } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { getPatientProfile, listPatients } from "./directory.service.js";

export const createPatientDirectoryRouter = (
    prisma: PrismaClient,
    authConfig: AuthConfig,
): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    router.get(
        "/",
        requireRole([
            userRoleSchema.enum.ADMIN,
            userRoleSchema.enum.SUPER_ADMIN,
            userRoleSchema.enum.DOCTOR,
            userRoleSchema.enum.RECEPTIONIST,
        ]),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = patientListQuerySchema.safeParse(req.query);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the patient search filters");
            }

            const result = patientListResponseSchema.parse(
                await listPatients(prisma, res.locals.authenticatedUser, parsed.data),
            );
            res.json(result);
        },
    );

    router.get(
        "/:identifier",
        requireRole([
            userRoleSchema.enum.ADMIN,
            userRoleSchema.enum.SUPER_ADMIN,
            userRoleSchema.enum.DOCTOR,
            userRoleSchema.enum.RECEPTIONIST,
        ]),
        async (req: Request, res: Response): Promise<void> => {
            const identifier = req.params.identifier;

            if (typeof identifier !== "string" || identifier.length === 0) {
                throw new HttpError(400, "VALIDATION_FAILED", "Enter a patient ID or MRN");
            }

            const result = patientProfileResponseSchema.parse(
                await getPatientProfile(prisma, res.locals.authenticatedUser, identifier),
            );
            res.json(result);
        },
    );

    return router;
};
