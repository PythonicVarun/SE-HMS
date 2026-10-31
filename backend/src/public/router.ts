import { publicOverviewResponseSchema } from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { getPublicOverview } from "./service.js";

export const createPublicRouter = (prisma: PrismaClient): Router => {
    const router = Router();

    router.get("/overview", async (_req: Request, res: Response): Promise<void> => {
        res.json(publicOverviewResponseSchema.parse(await getPublicOverview(prisma)));
    });

    return router;
};
