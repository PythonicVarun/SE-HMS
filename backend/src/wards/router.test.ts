// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import type { AuthConfig } from "../auth/config.js";
import { signAccessToken } from "../auth/tokens.js";
import type { PrismaClient } from "../generated/prisma/client.js";

mock.module("../auth/user-cache.js", () => ({
    getCachedUser: async () => undefined,
    setCachedUser: async () => {},
}));

const dummyAuthConfig: AuthConfig = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("Admission Router HTTP integration", () => {
    let server: ReturnType<import("express").Express["listen"]>;
    let baseUrl: string;
    const token = (userId: number, role: "DOCTOR" | "RECEPTIONIST" | "PATIENT" | "ADMIN") =>
        signAccessToken({ userId, role }, dummyAuthConfig);

    beforeAll(async () => {
        const express = (await import("express")).default;
        const { createAdmissionRouter } = await import("./router.js");
        const { errorHandler } = await import("../http/errors.js");
        const admission = {
            id: 1,
            patient_id: 100,
            bed_id: 5,
            attending_doctor_id: 200,
            admitted_at: new Date("2026-10-22T10:00:00.000Z"),
            discharged_at: null,
            discharge_summary: null,
        };
        const prisma = {
            users: {
                findUnique: mock(async ({ where }: { where: { id: number } }) => ({
                    role: (
                        { 10: "DOCTOR", 11: "RECEPTIONIST", 12: "PATIENT", 13: "ADMIN" } as Record<
                            number,
                            string
                        >
                    )[where.id],
                    status: "ACTIVE",
                })),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    beds: {
                        findUnique: mock(async () => ({ id: 5, status: "AVAILABLE" })),
                        update: mock(async () => ({ id: 5 })),
                    },
                    admissions: {
                        create: mock(async () => admission),
                        updateMany: mock(async () => ({ count: 1 })),
                        findUnique: mock(async () => ({
                            ...admission,
                            discharged_at: new Date("2026-10-23T10:00:00.000Z"),
                            discharge_summary: "Stable",
                            beds: { number: "B-101", daily_charge_minor: 200000n },
                        })),
                    },
                    invoice_line_items: {
                        findFirst: mock(async () => null),
                        create: mock(async () => ({ id: 10 })),
                    },
                    appointments: {
                        findUnique: mock(async () => ({ patient_id: 100, status: "COMPLETED" })),
                    },
                    invoices: {
                        findUnique: mock(async () => null),
                        upsert: mock(async () => ({
                            id: 20,
                            patient_id: 100,
                            status: "DRAFT",
                            total_minor: 0n,
                        })),
                        update: mock(async () => ({ total_minor: 200000n })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                }),
            ),
        } as unknown as PrismaClient;
        const app = express();
        app.use(express.json());
        app.use("/admissions", createAdmissionRouter(prisma, dummyAuthConfig));
        app.use(errorHandler);
        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}/admissions`;
    });

    afterAll(() => server?.close());

    test("Doctor can admit a patient", async () => {
        const response = await fetch(baseUrl, {
            method: "POST",
            headers: {
                authorization: `Bearer ${token(10, "DOCTOR")}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ patient_id: 100, bed_id: 5, attending_doctor_id: 200 }),
        });

        expect(response.status).toBe(201);
        expect(await response.json()).toMatchObject({ id: 1, bed_id: 5 });
    });

    test("Receptionist can discharge, while patients and admins cannot admit", async () => {
        const response = await fetch(`${baseUrl}/1/discharge`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${token(11, "RECEPTIONIST")}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ encounter_id: 42, discharge_summary: "Stable" }),
        });
        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({
            discharged_at: "2026-10-23T10:00:00.000Z",
            discharge_summary: "Stable",
        });

        for (const user of [
            { id: 12, role: "PATIENT" as const },
            { id: 13, role: "ADMIN" as const },
        ]) {
            const denied = await fetch(baseUrl, {
                method: "POST",
                headers: {
                    authorization: `Bearer ${token(user.id, user.role)}`,
                    "content-type": "application/json",
                },
                body: JSON.stringify({ patient_id: 100, bed_id: 5, attending_doctor_id: 200 }),
            });
            expect(denied.status).toBe(403);
        }
    });
});
