import { createStaffRequestSchema, updateAccountStatusSchema } from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import { hashPassword } from "../auth/password.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

export const createAdminRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    router.post(
        "/accounts",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = createStaffRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the details you entered");
            }

            const existing = await prisma.users.findFirst({
                where: { email: parsed.data.email },
            });

            if (existing !== null) {
                throw new HttpError(409, "EMAIL_TAKEN", "Email is already in use");
            }

            const passwordHash = await hashPassword(parsed.data.password);

            const user = await prisma.users.create({
                data: {
                    name: parsed.data.name,
                    email: parsed.data.email,
                    password_hash: passwordHash,
                    role: parsed.data.role,
                },
            });

            res.status(201).json({ id: user.id });
        },
    );

    router.patch(
        "/accounts/:id/status",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = updateAccountStatusSchema.safeParse(req.body);
            const id = Number(req.params.id);

            if (!parsed.success || Number.isNaN(id)) {
                throw new HttpError(400, "VALIDATION_FAILED", "Invalid request");
            }

            const user = await prisma.users.findUnique({ where: { id } });

            if (user === null) {
                throw new HttpError(404, "NOT_FOUND", "Account not found");
            }

            await prisma.users.update({
                where: { id },
                data: { status: parsed.data.status },
            });

            if (parsed.data.status === "SUSPENDED") {
                await prisma.refresh_tokens.updateMany({
                    where: { user_id: id, revoked_at: null },
                    data: { revoked_at: new Date() },
                });
            }

            res.sendStatus(204);
        },
    );

    return router;
};
