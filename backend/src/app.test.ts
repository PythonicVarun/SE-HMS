// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import { createApp } from "./app.js";
import type { PrismaClient } from "./generated/prisma/client.js";

describe("malformed login requests", () => {
    let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
    let baseUrl: string;
    const createAttempt = mock(async (_args: { data: Record<string, unknown> }) => ({}));

    beforeAll(() => {
        const app = createApp({
            prisma: { login_attempts: { create: createAttempt } } as unknown as PrismaClient,
            authConfig: {
                jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
                jwtIssuer: "hms-test",
                accessTokenTtlSeconds: 900,
                refreshTokenTtlMs: 604800000,
                cookieSecure: false,
                mail: undefined,
            },
        });
        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
    });

    afterAll(() => server?.close());

    test("logs JSON parser failures for the login endpoint", async () => {
        createAttempt.mockClear();
        const response = await fetch(`${baseUrl}/auth/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "User-Agent": "malformed-login-test",
                "X-Forwarded-For": "203.0.113.20",
            },
            body: "{invalid json",
        });

        expect(response.status).toBe(400);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                email: null,
                success: false,
                failure_reason: "INVALID_REQUEST",
                ip_address: "203.0.113.20",
                user_agent: "malformed-login-test",
            },
        });
    });
});
