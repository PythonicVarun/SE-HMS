import { roleDashboardResponseSchema } from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { getRoleDashboard } from "./service.js";

export const createDashboardRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));

    router.get("/", async (_req: Request, res: Response): Promise<void> => {
        const dashboard = await getRoleDashboard(prisma, res.locals.authenticatedUser);
        res.json(roleDashboardResponseSchema.parse(dashboard));
    });

    return router;
};
