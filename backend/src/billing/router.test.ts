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

describe("Billing Router HTTP Integration", () => {
    let app: express.Express;
    let server: ReturnType<express.Express["listen"]>;
    let baseUrl: string;

    const receptionistToken = signAccessToken(
        { userId: 40, role: "RECEPTIONIST" },
        dummyAuthConfig,
    );
    const patientToken = signAccessToken({ userId: 20, role: "PATIENT" }, dummyAuthConfig);
    const adminToken = signAccessToken({ userId: 30, role: "ADMIN" }, dummyAuthConfig);

    const mockInvoiceResponse = {
        id: 1,
        number: "ENC-42",
        appointment_id: 42,
        patient_id: 7,
        status: "DRAFT",
        total_minor: 50000n,
        invoice_line_items: [
            {
                id: 1,
                source_type: "CONSULTATION",
                source_id: 100,
                description: "Consultation fee",
                quantity: 1,
                unit_price_minor: 50000n,
                amount_minor: 50000n,
            },
        ],
        payments: [],
    };

    beforeAll(async () => {
        const { createBillingRouter } = await import("./router.js");
        app = express();
        app.use(express.json());

        const prismaMock = {
            users: {
                findUnique: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 10) {
                        return { role: "DOCTOR", status: "ACTIVE" };
                    }
                    if (args.where.id === 20) {
                        return { role: "PATIENT", status: "ACTIVE" };
                    }
                    if (args.where.id === 30) {
                        return { role: "ADMIN", status: "ACTIVE" };
                    }
                    if (args.where.id === 40) {
                        return { role: "RECEPTIONIST", status: "ACTIVE" };
                    }
                    return null;
                }),
            },
            appointments: {
                findFirst: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 42) {
                        return { id: 42, status: "COMPLETED" };
                    }
                    return null;
                }),
                findUnique: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 42) {
                        return { id: 42, patient_id: 7, status: "COMPLETED" };
                    }
                    return null;
                }),
            },
            invoices: {
                upsert: mock(async () => mockInvoiceResponse),
                findUnique: mock(async () => mockInvoiceResponse),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    invoice_line_items: {
                        findFirst: mock(async (args: { where: { source_id: number } }) => {
                            if (args.where.source_id === 999) {
                                return { id: 99 }; // simulate duplicate!
                            }
                            return null;
                        }),
                        create: mock(async () => ({ id: 1 })),
                    },
                    consultations: {
                        findUnique: mock(async () => ({
                            id: 100,
                            appointment_id: 42,
                            appointments: {
                                patient_id: 7,
                                doctors: { consultation_fee_minor: 50000n },
                            },
                        })),
                    },
                    lab_order_items: {
                        findUnique: mock(async () => ({
                            id: 200,
                            lab_orders: {
                                patient_id: 7,
                                consultations: { appointment_id: 42 },
                            },
                            lab_tests: { name: "CBC", price_minor: 150000n },
                        })),
                    },
                    admissions: {
                        findUnique: mock(async () => ({
                            id: 300,
                            patient_id: 7,
                            admitted_at: new Date("2026-10-10T00:00:00Z"),
                            discharged_at: new Date("2026-10-12T00:00:00Z"),
                            beds: { number: "101", daily_charge_minor: 200000n },
                        })),
                    },
                    appointments: {
                        findUnique: mock(async () => ({ patient_id: 7 })),
                    },
                    invoices: {
                        findUnique: mock(async () => ({
                            id: 1,
                            status: "ISSUED",
                            total_minor: 50000n,
                            payments: [],
                        })),
                        upsert: mock(async () => mockInvoiceResponse),
                        update: mock(async () => ({ total_minor: 200000n })),
                        updateMany: mock(async () => ({ count: 1 })),
                    },
                    payments: { create: mock(async () => ({ id: 1 })) },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return cb(tx);
            }),
        } as unknown as PrismaClient;

        app.use("/billing", createBillingRouter(prismaMock, dummyAuthConfig));
        app.use(errorHandler);

        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}/billing`;
    });

    afterAll(() => {
        server?.close();
    });

    test("POST /billing/invoices creates or gets invoice for Receptionist (201)", async () => {
        const res = await fetch(`${baseUrl}/invoices`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${receptionistToken}`,
            },
            body: JSON.stringify({ encounter_id: 42 }),
        });
        expect(res.status).toBe(201);
        const data = (await res.json()) as { encounter_id: number; status: string };
        expect(data.encounter_id).toBe(42);
        expect(data.status).toBe("DRAFT");
    });

    test("POST /billing/invoices rejects Patient with 403 Forbidden", async () => {
        const res = await fetch(`${baseUrl}/invoices`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${patientToken}`,
            },
            body: JSON.stringify({ encounter_id: 42 }),
        });
        expect(res.status).toBe(403);
    });

    test("POST /billing/invoices rejects unauthenticated with 401", async () => {
        const res = await fetch(`${baseUrl}/invoices`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ encounter_id: 42 }),
        });
        expect(res.status).toBe(401);
    });

    test("POST /billing/invoices rejects invalid body with 400", async () => {
        const res = await fetch(`${baseUrl}/invoices`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ encounter_id: "not-a-number" }),
        });
        expect(res.status).toBe(400);
    });

    test("POST /billing/charges/consultation posts charge with 201", async () => {
        const res = await fetch(`${baseUrl}/charges/consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${receptionistToken}`,
            },
            body: JSON.stringify({ encounter_id: 42, source_id: 100 }),
        });
        expect(res.status).toBe(201);
        const data = (await res.json()) as { total_minor: string };
        expect(data.total_minor).toBe("50000");
    });

    test("POST /billing/charges/consultation rejects duplicate charge with 409 DUPLICATE_CHARGE", async () => {
        const res = await fetch(`${baseUrl}/charges/consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${receptionistToken}`,
            },
            body: JSON.stringify({ encounter_id: 42, source_id: 999 }),
        });
        expect(res.status).toBe(409);
        const data = (await res.json()) as { error: { code: string; message: string } };
        expect(data.error.code).toBe("DUPLICATE_CHARGE");
    });

    test("POST /billing/charges/lab-test posts lab charge with 201", async () => {
        const res = await fetch(`${baseUrl}/charges/lab-test`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${receptionistToken}`,
            },
            body: JSON.stringify({ encounter_id: 42, source_id: 200 }),
        });
        expect(res.status).toBe(201);
    });

    test("POST /billing/charges/bed posts bed charge with 201", async () => {
        const res = await fetch(`${baseUrl}/charges/bed`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ encounter_id: 42, source_id: 300 }),
        });
        expect(res.status).toBe(201);
    });

    test("POST /billing/invoices/:id/payments records a payment", async () => {
        const res = await fetch(`${baseUrl}/invoices/1/payments`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ amount_minor: "50000", method: "UPI", reference: "txn-1" }),
        });
        expect(res.status).toBe(201);
    });

    test("POST /billing/invoices/:id/payments rejects invalid payment data", async () => {
        const res = await fetch(`${baseUrl}/invoices/1/payments`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${adminToken}`,
            },
            body: JSON.stringify({ amount_minor: "0", method: "UPI", reference: "txn-1" }),
        });
        expect(res.status).toBe(400);
    });
});
