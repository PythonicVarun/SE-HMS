// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import cookieParser from "cookie-parser";
import express from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AuthConfig } from "./config.js";
import { createAuthRouter } from "./router.js";
import { logout } from "./service.js";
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
});
