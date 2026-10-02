// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import cookieParser from "cookie-parser";
import express from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { errorHandler } from "../http/errors.js";
import type { AuthConfig } from "./config.js";
import { createAuthRouter } from "./router.js";
import { logout, refreshSession } from "./service.js";
import { hashRefreshToken } from "./tokens.js";

const dummyAuthConfig: AuthConfig = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("logout service", () => {
    test("revokes refresh token by hash where revoked_at is null", async () => {
        let capturedWhere: unknown;
        let capturedData: unknown;

        const prismaMock = {
            refresh_tokens: {
                updateMany: mock(async (args: { where: unknown; data: { revoked_at: Date } }) => {
                    capturedWhere = args.where;
                    capturedData = args.data;
                    return { count: 1 };
                }),
            },
        } as unknown as PrismaClient;

        const rawToken = "sample-raw-refresh-token";
        await logout(prismaMock, rawToken);

        expect(capturedWhere).toEqual({
            token_hash: hashRefreshToken(rawToken),
            revoked_at: null,
        });
        expect((capturedData as { revoked_at: Date }).revoked_at).toBeInstanceOf(Date);
    });

    test("logged-out token cannot be used to refresh a session", async () => {
        const rawToken = "logged-out-refresh-token";
        const tokenHash = hashRefreshToken(rawToken);

        const tokensTable = new Map<string, { userId: number; revokedAt: Date | null }>();
        tokensTable.set(tokenHash, { userId: 42, revokedAt: null });

        const prismaMock = {
            refresh_tokens: {
                updateMany: mock(
                    async (args: {
                        where: { token_hash: string; revoked_at: null };
                        data: { revoked_at: Date };
                    }) => {
                        const existing = tokensTable.get(args.where.token_hash);
                        if (existing && existing.revokedAt === null) {
                            existing.revokedAt = args.data.revoked_at;
                            return { count: 1 };
                        }
                        return { count: 0 };
                    },
                ),
                findUnique: mock(async (args: { where: { token_hash: string } }) => {
                    const existing = tokensTable.get(args.where.token_hash);
                    if (!existing) return null;
                    return {
                        id: 1,
                        user_id: existing.userId,
                        token_hash: args.where.token_hash,
                        expires_at: new Date(Date.now() + 60000),
                        revoked_at: existing.revokedAt,
                        users: { status: "ACTIVE" },
                    };
                }),
            },
        } as unknown as PrismaClient;

        // 1. Revoke via logout
        await logout(prismaMock, rawToken);

        // 2. Attempting to refresh with the revoked token must fail
        await expect(refreshSession(prismaMock, dummyAuthConfig, rawToken)).rejects.toThrow(
            "Refresh token has already been used",
        );
    });
});

describe("POST /auth/logout endpoint", () => {
    let app: express.Express;
    let server: ReturnType<express.Express["listen"]>;
    let baseUrl: string;
    let updateManyCalls: Array<{ where: unknown; data: unknown }> = [];

    beforeAll(() => {
        app = express();
        app.use(cookieParser());

        const prismaMock = {
            refresh_tokens: {
                updateMany: mock(async (args: { where: unknown; data: unknown }) => {
                    updateManyCalls.push(args);
                    return { count: 1 };
                }),
            },
        } as unknown as PrismaClient;

        app.use("/auth", createAuthRouter(prismaMock, dummyAuthConfig));

        server = app.listen(0);
        const port = (server.address() as AddressInfo).port;
        baseUrl = `http://localhost:${port}`;
    });

    afterAll(() => {
        server?.close();
    });

    test("revokes token presented in cookie, clears cookie, and returns 204", async () => {
        updateManyCalls = [];
        const rawToken = "active-refresh-cookie-value";

        const response = await fetch(`${baseUrl}/auth/logout`, {
            method: "POST",
            headers: {
                Cookie: `hms_refresh=${rawToken}`,
            },
        });

        expect(response.status).toBe(204);
        expect(updateManyCalls.length).toBe(1);
        expect(updateManyCalls[0]?.where).toEqual({
            token_hash: hashRefreshToken(rawToken),
            revoked_at: null,
        });

        const setCookie = response.headers.get("set-cookie");
        expect(setCookie).toBeTruthy();
        expect(setCookie).toContain("hms_refresh=;");
    });

    test("handles logout cleanly even when no refresh cookie was present", async () => {
        updateManyCalls = [];

        const response = await fetch(`${baseUrl}/auth/logout`, {
            method: "POST",
        });

        expect(response.status).toBe(204);
        expect(updateManyCalls.length).toBe(0);

        const setCookie = response.headers.get("set-cookie");
        expect(setCookie).toBeTruthy();
        expect(setCookie).toContain("hms_refresh=;");
    });

    test("POST /auth/refresh rejects with 401 when using a token after logout", async () => {
        const rawToken = "session-cookie-to-be-logged-out";
        const tokenHash = hashRefreshToken(rawToken);
        let isRevoked = false;

        const testApp = express();
        testApp.use(cookieParser());

        const prismaMock = {
            refresh_tokens: {
                updateMany: mock(
                    async (args: {
                        where: { token_hash?: string };
                        data: { revoked_at: Date };
                    }) => {
                        if (args.where.token_hash === tokenHash) {
                            isRevoked = true;
                        }
                        return { count: 1 };
                    },
                ),
                findUnique: mock(async (args: { where: { token_hash: string } }) => {
                    if (args.where.token_hash !== tokenHash) return null;
                    return {
                        id: 1,
                        user_id: 99,
                        token_hash: tokenHash,
                        expires_at: new Date(Date.now() + 60000),
                        revoked_at: isRevoked ? new Date() : null,
                        users: { status: "ACTIVE" },
                    };
                }),
            },
        } as unknown as PrismaClient;

        testApp.use("/auth", createAuthRouter(prismaMock, dummyAuthConfig));
        testApp.use(errorHandler);

        const testServer = testApp.listen(0);
        const testPort = (testServer.address() as AddressInfo).port;
        const testUrl = `http://localhost:${testPort}`;

        try {
            // 1. Log out
            const logoutRes = await fetch(`${testUrl}/auth/logout`, {
                method: "POST",
                headers: { Cookie: `hms_refresh=${rawToken}` },
            });
            expect(logoutRes.status).toBe(204);

            // 2. Try to refresh with the same token after logout
            const refreshRes = await fetch(`${testUrl}/auth/refresh`, {
                method: "POST",
                headers: { Cookie: `hms_refresh=${rawToken}` },
            });
            expect(refreshRes.status).toBe(401);
            const body = (await refreshRes.json()) as { error: { code: string } };
            expect(body.error.code).toBe("INVALID_REFRESH_TOKEN");
        } finally {
            testServer.close();
        }
    });
});
