import type { UserRole } from "@hms/shared";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import type { AuthConfig } from "./config.js";
import { type Action, type Resource, ROLE_PERMISSIONS } from "./rbac.js";
import { verifyAccessToken } from "./tokens.js";
import { getCachedUser, setCachedUser } from "./user-cache.js";

export interface AuthenticatedPrincipal {
    userId: number;
    role: UserRole;
}

declare global {
    namespace Express {
        interface Locals {
            authenticatedUser: AuthenticatedPrincipal;
        }
    }
}

export const requireAuthentication =
    (prisma: PrismaClient, config: AuthConfig) =>
    async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
        const authorization = _req.get("authorization");
        const match = authorization?.match(/^Bearer\s+(.+)$/i);

        if (match?.[1] === undefined) {
            throw new HttpError(401, "UNAUTHENTICATED", "Sign in to access patient records");
        }

        let userId: number;

        try {
            userId = verifyAccessToken(match[1], config).userId;
        } catch (error) {
            if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
                throw new HttpError(401, "UNAUTHENTICATED", "Your session is no longer valid");
            }

            throw error;
        }

        const cachedUser = await getCachedUser(userId);
        const user =
            cachedUser ??
            (await prisma.users.findUnique({
                where: { id: userId },
                select: { role: true, status: true },
            }));

        if (user === null) {
            throw new HttpError(401, "UNAUTHENTICATED", "Your account is no longer available");
        }

        if (user.status !== "ACTIVE") {
            throw new HttpError(403, "ACCOUNT_INACTIVE", "This account is not active");
        }

        if (cachedUser === undefined) {
            await setCachedUser(userId, user);
        }

        res.locals.authenticatedUser = { userId, role: user.role };
        next();
    };

export const requirePermission =
    (resource: Resource, action: Action) =>
    (_req: Request, res: Response, next: NextFunction): void => {
        const user = res.locals.authenticatedUser;

        if (user === undefined) {
            throw new HttpError(401, "UNAUTHENTICATED", "Sign in to access this resource");
        }

        const allowedRoles = ROLE_PERMISSIONS[resource][action];

        if (!allowedRoles.includes(user.role)) {
            throw new HttpError(
                403,
                "FORBIDDEN",
                "You do not have permission to access this resource",
            );
        }

        next();
    };
