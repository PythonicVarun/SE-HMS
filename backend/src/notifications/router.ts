import {
    notificationListQuerySchema,
    notificationListResponseSchema,
    notificationSchema,
    notificationUnreadCountResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { countUnreadNotifications, listNotifications, markNotificationRead } from "./service.js";

const parseNotificationId = (raw: string | string[] | undefined): number => {
    if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid notification ID");
    }
    const id = Number(raw);
    if (!Number.isSafeInteger(id)) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid notification ID");
    }
    return id;
};

export const createNotificationRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();
    router.use(requireAuthentication(prisma, authConfig));

    router.get("/", async (req: Request, res: Response): Promise<void> => {
        const parsed = notificationListQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Check the notification pagination");
        }
        res.json(
            notificationListResponseSchema.parse(
                await listNotifications(prisma, res.locals.authenticatedUser.userId, parsed.data),
            ),
        );
    });

    router.get("/unread-count", async (_req: Request, res: Response): Promise<void> => {
        res.json(
            notificationUnreadCountResponseSchema.parse(
                await countUnreadNotifications(prisma, res.locals.authenticatedUser.userId),
            ),
        );
    });

    router.post("/:notificationId/read", async (req: Request, res: Response): Promise<void> => {
        res.json(
            notificationSchema.parse(
                await markNotificationRead(
                    prisma,
                    res.locals.authenticatedUser.userId,
                    parseNotificationId(req.params.notificationId),
                ),
            ),
        );
    });

    return router;
};
