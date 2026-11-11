// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";

mock.module("../auth/user-cache.js", () => ({
    connectUserCache: async () => {},
    getCachedUser: async () => undefined,
    setCachedUser: async () => {},
    invalidateCachedUser: async () => {},
}));

import express from "express";
import type { AuthConfig } from "../auth/config.js";
import { signAccessToken } from "../auth/tokens.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { errorHandler } from "../http/errors.js";

const dummyAuthConfig: AuthConfig = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("Lab Tests Router HTTP Integration", () => {
    let app: express.Express;
    let server: ReturnType<express.Express["listen"]>;
    let baseUrl: string;

    const adminToken = signAccessToken({ userId: 5, role: "ADMIN" }, dummyAuthConfig);
    const doctorToken = signAccessToken({ userId: 10, role: "DOCTOR" }, dummyAuthConfig);
    const patientToken = signAccessToken({ userId: 20, role: "PATIENT" }, dummyAuthConfig);

    const mockRow = {
        id: 1,
        code: "CBC-001",
        name: "Complete Blood Count",
        sample_type: "Blood",
        price_minor: 150000n,
        reference_range: "WBC 4000-11000/µL",
        deleted_at: null,
        created_at: new Date("2026-10-07T09:00:00Z"),
        updated_at: new Date("2026-10-07T09:00:00Z"),
    };

    beforeAll(async () => {
        const { createLabTestRouter } = await import("./router.js");
        app = express();
        app.use(express.json());

        const labTests = {
            create: mock(async () => mockRow),
            findMany: mock(async () => [mockRow]),
            findUnique: mock(async (args: { where: { id: number } }) => {
                if (args.where.id === 1) return mockRow;
                return null;
            }),
            update: mock(async () => ({
                ...mockRow,
                name: "Updated CBC",
                updated_at: new Date(),
            })),
        };
        const prismaMock = {
            users: {
                findUnique: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 5) return { role: "ADMIN", status: "ACTIVE" };
                    if (args.where.id === 10) return { role: "DOCTOR", status: "ACTIVE" };
                    if (args.where.id === 20) return { role: "PATIENT", status: "ACTIVE" };
                    return null;
                }),
            },
            lab_tests: labTests,
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({ lab_tests: labTests, audit_logs: { create: mock(async () => ({})) } }),
            ),
        } as unknown as PrismaClient;

        app.use("/lab-tests", createLabTestRouter(prismaMock, dummyAuthConfig));
        app.use(errorHandler);

        server = app.listen(0);
        const port = (server.address() as AddressInfo).port;
        baseUrl = `http://localhost:${port}`;
    });

    afterAll(() => {
        server?.close();
    });

    // --- GET /lab-tests ---

    test("GET /lab-tests returns 200 for Admin", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });

        expect(res.status).toBe(200);
        const data = (await res.json()) as { tests: unknown[] };
        expect(data.tests).toHaveLength(1);
    });

    test("GET /lab-tests returns 200 for Doctor (read access)", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            headers: { Authorization: `Bearer ${doctorToken}` },
        });

        expect(res.status).toBe(200);
    });

    test("GET /lab-tests returns 403 for Patient (no access)", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            headers: { Authorization: `Bearer ${patientToken}` },
        });

        expect(res.status).toBe(403);
    });

    test("GET /lab-tests rejects unauthenticated requests with 401", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`);
        expect(res.status).toBe(401);
    });

    // --- GET /lab-tests/:id ---

    test("GET /lab-tests/:id returns 200 for a valid test", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/1`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });

        expect(res.status).toBe(200);
        const data = (await res.json()) as { id: number; code: string };
        expect(data.id).toBe(1);
        expect(data.code).toBe("CBC-001");
    });

    test("GET /lab-tests/:id returns 404 for non-existent test", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/999`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });

        expect(res.status).toBe(404);
    });

    test("GET /lab-tests/:id returns 400 for invalid ID", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/abc`, {
            headers: { Authorization: `Bearer ${adminToken}` },
        });

        expect(res.status).toBe(400);
    });

    // --- POST /lab-tests ---

    test("POST /lab-tests creates entry for Admin (201)", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                code: "CBC-001",
                name: "Complete Blood Count",
                sample_type: "Blood",
                price_minor: 150000,
            }),
        });

        expect(res.status).toBe(201);
        const data = (await res.json()) as { id: number };
        expect(data.id).toBe(1);
    });

    test("POST /lab-tests rejects Doctor (no write access) with 403", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                code: "CBC-001",
                name: "Complete Blood Count",
                sample_type: "Blood",
                price_minor: 150000,
            }),
        });

        expect(res.status).toBe(403);
    });

    test("POST /lab-tests rejects missing required fields with 400", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                code: "",
                name: "",
            }),
        });

        expect(res.status).toBe(400);
        const data = (await res.json()) as { error: { code: string } };
        expect(data.error.code).toBe("VALIDATION_FAILED");
    });

    test("POST /lab-tests rejects negative price with 400", async () => {
        const res = await fetch(`${baseUrl}/lab-tests`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                code: "X-001",
                name: "Test",
                sample_type: "Blood",
                price_minor: -100,
            }),
        });

        expect(res.status).toBe(400);
    });

    // --- PATCH /lab-tests/:id ---

    test("PATCH /lab-tests/:id updates entry for Admin (200)", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/1`, {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${adminToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ name: "Updated CBC" }),
        });

        expect(res.status).toBe(200);
        const data = (await res.json()) as { name: string };
        expect(data.name).toBe("Updated CBC");
    });

    test("PATCH /lab-tests/:id rejects Doctor with 403", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/1`, {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ name: "Updated" }),
        });

        expect(res.status).toBe(403);
    });

    // --- DELETE /lab-tests/:id ---

    test("DELETE /lab-tests/:id deactivates entry for Admin (204)", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/1`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${adminToken}` },
        });

        expect(res.status).toBe(204);
    });

    test("DELETE /lab-tests/:id rejects Doctor with 403", async () => {
        const res = await fetch(`${baseUrl}/lab-tests/1`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${doctorToken}` },
        });

        expect(res.status).toBe(403);
    });
});
