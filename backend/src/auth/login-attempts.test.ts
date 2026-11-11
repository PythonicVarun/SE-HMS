// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import express from "express";
import type { PrismaClient } from "../generated/prisma/client.js";
import { errorHandler } from "../http/errors.js";
import { hashPassword } from "./password.js";
import { createAuthRouter } from "./router.js";

const config = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("POST /auth/login audit logging", () => {
    let server: ReturnType<express.Express["listen"]>;
    let baseUrl: string;
    let passwordHash = "";
    let foundUser: {
        id: number;
        name: string;
        email: string;
        role: "PATIENT";
        status: "ACTIVE" | "INACTIVE";
        password_hash: string;
        failed_login_attempts: number;
        locked_until: Date | null;
    } | null = null;
    const makeUser = (status: "ACTIVE" | "INACTIVE") => ({
        id: 42,
        name: "Test Patient",
        email: "test.patient@example.invalid",
        role: "PATIENT" as const,
        status,
        password_hash: passwordHash,
        failed_login_attempts: 0,
        locked_until: null,
    });
    const attempts: Array<Record<string, unknown> & { attempted_at: Date }> = [];
    const createAttempt = mock(async ({ data }: { data: Record<string, unknown> }) => {
        attempts.push({ ...data, attempted_at: new Date() });
        return {};
    });
    const findUser = mock(async () => foundUser);
    const countAttempts = mock(
        async ({ where }: { where: { user_id: number; attempted_at: { gte: Date } } }) =>
            attempts.filter(
                (attempt) =>
                    attempt.user_id === where.user_id &&
                    attempt.success === false &&
                    attempt.failure_reason === "INVALID_CREDENTIALS" &&
                    attempt.attempted_at >= where.attempted_at.gte,
            ).length,
    );
    const updateUser = mock(
        async ({
            data,
        }: {
            data: { failed_login_attempts: number; locked_until: Date | null };
        }) => {
            if (foundUser !== null) {
                Object.assign(foundUser, data);
            }
            return foundUser;
        },
    );
    const prismaMock = {
        login_attempts: { create: createAttempt, count: countAttempts },
        users: { findFirst: findUser, update: updateUser },
        $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
            callback({ refresh_tokens: { create: async () => ({ id: 42 }) } }),
    } as unknown as PrismaClient;

    beforeAll(async () => {
        passwordHash = await hashPassword("correct-password");
        foundUser = makeUser("ACTIVE");
        const app = express();
        app.set("trust proxy", 1);
        app.use(express.json());
        app.use("/auth", createAuthRouter(prismaMock, config));
        app.use(errorHandler);
        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
    });

    afterAll(() => server?.close());

    const loginRequest = async (email: string, password: string): Promise<Response> =>
        fetch(`${baseUrl}/auth/login`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "User-Agent": "login-test-agent",
                "X-Forwarded-For": "203.0.113.10",
            },
            body: JSON.stringify({ email, password }),
        });

    test("records malformed login requests with client metadata and no user", async () => {
        createAttempt.mockClear();
        const response = await loginRequest("not-an-email", "");

        expect(response.status).toBe(400);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                email: "not-an-email",
                success: false,
                failure_reason: "INVALID_REQUEST",
                ip_address: "203.0.113.10",
                user_agent: "login-test-agent",
            },
        });
    });

    test("logs unknown email failures without a user id", async () => {
        createAttempt.mockClear();
        foundUser = null;

        const response = await loginRequest("missing@example.invalid", "guess");

        expect(response.status).toBe(401);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                email: "missing@example.invalid",
                success: false,
                failure_reason: "INVALID_CREDENTIALS",
                ip_address: "203.0.113.10",
                user_agent: "login-test-agent",
            },
        });
    });

    test("logs incorrect passwords with the matching user id", async () => {
        createAttempt.mockClear();
        foundUser = makeUser("ACTIVE");

        const response = await loginRequest("test.patient@example.invalid", "wrong-password");

        expect(response.status).toBe(401);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                user_id: 42,
                email: "test.patient@example.invalid",
                success: false,
                failure_reason: "INVALID_CREDENTIALS",
                ip_address: "203.0.113.10",
                user_agent: "login-test-agent",
            },
        });
    });

    test("logs inactive account failures with the matching user id", async () => {
        createAttempt.mockClear();
        foundUser = makeUser("INACTIVE");

        const response = await loginRequest("test.patient@example.invalid", "correct-password");

        expect(response.status).toBe(403);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                user_id: 42,
                email: "test.patient@example.invalid",
                success: false,
                failure_reason: "ACCOUNT_INACTIVE",
                ip_address: "203.0.113.10",
                user_agent: "login-test-agent",
            },
        });
    });

    test("logs successful logins and issues a session", async () => {
        createAttempt.mockClear();
        foundUser = makeUser("ACTIVE");

        const response = await loginRequest("test.patient@example.invalid", "correct-password");

        expect(response.status).toBe(200);
        expect(createAttempt).toHaveBeenCalledWith({
            data: {
                user_id: 42,
                email: "test.patient@example.invalid",
                success: true,
                ip_address: "203.0.113.10",
                user_agent: "login-test-agent",
            },
        });
        expect(response.headers.get("set-cookie")).toContain("hms_refresh=");
    });

    test("locks after five recent credential failures and allows login after expiry", async () => {
        attempts.length = 0;
        foundUser = makeUser("ACTIVE");

        for (let i = 0; i < 5; i += 1) {
            expect(
                (await loginRequest("test.patient@example.invalid", "wrong-password")).status,
            ).toBe(401);
        }

        expect(foundUser.locked_until).toBeInstanceOf(Date);
        expect(foundUser.locked_until?.getTime()).toBeGreaterThan(Date.now());
        const lockedResponse = await loginRequest(
            "test.patient@example.invalid",
            "correct-password",
        );
        expect(lockedResponse.status).toBe(401);
        expect(await lockedResponse.json()).toEqual({
            error: { code: "INVALID_CREDENTIALS", message: "Email or password is incorrect" },
        });
        expect(attempts.at(-1)).toMatchObject({
            user_id: 42,
            success: false,
            failure_reason: "ACCOUNT_LOCKED",
        });

        for (const attempt of attempts) {
            attempt.attempted_at = new Date(Date.now() - 16 * 60 * 1000);
        }
        foundUser.locked_until = new Date(Date.now() - 1);
        const unlockedResponse = await loginRequest(
            "test.patient@example.invalid",
            "correct-password",
        );

        expect(unlockedResponse.status).toBe(200);
        expect(foundUser.failed_login_attempts).toBe(0);
        expect(foundUser.locked_until).toBeNull();
    });
});
