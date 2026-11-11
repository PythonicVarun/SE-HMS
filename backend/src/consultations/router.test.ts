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

describe("Consultations Router HTTP Integration", () => {
    let app: express.Express;
    let server: ReturnType<express.Express["listen"]>;
    let baseUrl: string;

    const doctorToken = signAccessToken({ userId: 10, role: "DOCTOR" }, dummyAuthConfig);
    const patientToken = signAccessToken({ userId: 20, role: "PATIENT" }, dummyAuthConfig);
    const createReadAudit = mock(
        async (_args: {
            data: { action: string; entity_type: string; entity_id: number | null };
        }) => ({}),
    );

    beforeAll(async () => {
        const { createConsultationRouter } = await import("./router.js");
        app = express();
        app.use(express.json());

        const prismaMock = {
            audit_logs: { create: createReadAudit },
            users: {
                findUnique: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 10) {
                        return { role: "DOCTOR", status: "ACTIVE" };
                    }
                    if (args.where.id === 20) {
                        return { role: "PATIENT", status: "ACTIVE" };
                    }
                    return null;
                }),
            },
            doctors: {
                findUnique: mock(async (args: { where: { user_id: number } }) => {
                    if (args.where.user_id === 10) {
                        return { id: 1, users: { name: "Dr. Jane Smith" } };
                    }
                    return null;
                }),
            },
            consultations: {
                findUnique: mock(async (args: { where: { id: number } }) => {
                    if (args.where.id === 100) {
                        return {
                            id: 100,
                            appointment_id: 200,
                            chief_complaint: "Cough and cold",
                            findings: "Mild chest congestion",
                            diagnosis: "Upper respiratory tract infection",
                            advice: "Steam inhalation",
                            follow_up_date: new Date("2026-10-14"),
                            completed_at: null,
                            deleted_at: null,
                            created_at: new Date("2026-10-07T08:00:00Z"),
                            prescriptions: null,
                            appointments: {
                                doctor_id: 1,
                                patient_id: 42,
                                doctors: {
                                    registration_no: "DOC-12345",
                                    users: { name: "Dr. Jane Smith" },
                                },
                                patients: { name: "Asha Rao" },
                            },
                            consultation_amendments: [],
                        };
                    }
                    if (args.where.id === 101) {
                        // Completed consultation
                        return {
                            id: 101,
                            appointment_id: 201,
                            chief_complaint: "Knee pain",
                            findings: "Swelling on right knee",
                            diagnosis: "Osteoarthritis",
                            advice: "Physiotherapy",
                            follow_up_date: null,
                            completed_at: new Date("2026-10-07T09:00:00Z"),
                            deleted_at: null,
                            created_at: new Date("2026-10-07T08:00:00Z"),
                            prescriptions: null,
                            appointments: {
                                doctor_id: 1,
                                patient_id: 42,
                                doctors: {
                                    registration_no: "DOC-12345",
                                    users: { name: "Dr. Jane Smith" },
                                },
                                patients: { name: "Asha Rao" },
                            },
                            consultation_amendments: [],
                        };
                    }
                    return null;
                }),
                findMany: mock(async () => []),
            },
            patients: {
                findUnique: mock(async () => ({
                    id: 42,
                    name: "Asha Rao",
                    allergies: "None",
                    chronic_conditions: "None",
                })),
            },
            $transaction: mock(async (cb: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    prescriptions: {
                        create: mock(async () => ({ id: 70 })),
                        findUniqueOrThrow: mock(async () => ({
                            id: 70,
                            consultation_id: 100,
                            issued_at: new Date("2026-10-07T10:00:00Z"),
                            prescription_items: [
                                {
                                    id: 1,
                                    drug_name: "Cetirizine",
                                    strength: "10mg",
                                    dose: "1 tab",
                                    frequency: "Night",
                                    duration_days: 5,
                                    instructions: null,
                                    medicine_id: null,
                                },
                            ],
                        })),
                    },
                    prescription_items: {
                        createMany: mock(async () => ({ count: 1 })),
                    },
                    lab_orders: {
                        create: mock(async () => ({ id: 50 })),
                        findUniqueOrThrow: mock(async () => ({
                            id: 50,
                            consultation_id: 100,
                            patient_id: 42,
                            ordered_by_doctor_id: 1,
                            status: "ORDERED",
                            ordered_at: new Date("2026-10-07T10:00:00Z"),
                            lab_order_items: [
                                {
                                    id: 1,
                                    lab_test_id: 10,
                                    reference_range: "WBC 4000-11000/µL",
                                    lab_tests: { code: "CBC-001", name: "Complete Blood Count" },
                                },
                            ],
                        })),
                    },
                    lab_order_items: {
                        createMany: mock(async () => ({ count: 1 })),
                    },
                    consultation_amendments: {
                        create: mock(async () => ({
                            id: 1,
                            consultation_id: 100,
                            author_user_id: 10,
                            text: "Physiotherapy twice weekly scheduled.",
                            created_at: new Date("2026-10-07T11:00:00Z"),
                        })),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return cb(tx);
            }),
            lab_tests: {
                findMany: mock(async () => [
                    {
                        id: 10,
                        code: "CBC-001",
                        name: "Complete Blood Count",
                        price_minor: 150000n,
                        reference_range: "WBC 4000-11000/µL",
                    },
                ]),
            },
            consultation_amendments: {
                create: mock(
                    async (args: {
                        data: { text: string; author_user_id: number; consultation_id: number };
                    }) => ({
                        id: 1,
                        consultation_id: args.data.consultation_id,
                        author_user_id: args.data.author_user_id,
                        text: args.data.text,
                        created_at: new Date("2026-10-07T11:00:00Z"),
                    }),
                ),
            },
        } as unknown as PrismaClient;

        app.use("/consultations", createConsultationRouter(prismaMock, dummyAuthConfig));
        app.use(errorHandler);

        server = app.listen(0);
        const port = (server.address() as AddressInfo).port;
        baseUrl = `http://localhost:${port}`;
    });

    afterAll(() => {
        server?.close();
    });

    test("GET /consultations/:id returns 200 with consultation details", async () => {
        const res = await fetch(`${baseUrl}/consultations/100`, {
            headers: { Authorization: `Bearer ${doctorToken}` },
        });

        expect(res.status).toBe(200);
        const data = (await res.json()) as { id: number; chief_complaint: string };
        expect(data.id).toBe(100);
        expect(data.chief_complaint).toBe("Cough and cold");
        expect(createReadAudit).toHaveBeenCalledWith({
            data: expect.objectContaining({
                action: "MEDICAL_RECORD_READ",
                entity_type: "consultations",
                entity_id: 100,
            }),
        });
    });

    test("GET /consultations/:id rejects invalid ID with 400", async () => {
        const res = await fetch(`${baseUrl}/consultations/invalid-id`, {
            headers: { Authorization: `Bearer ${doctorToken}` },
        });

        expect(res.status).toBe(400);
        const data = (await res.json()) as { error: { code: string } };
        expect(data.error.code).toBe("VALIDATION_FAILED");
    });

    test("POST /consultations/:id/prescriptions creates prescription (201)", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/prescriptions`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                items: [
                    {
                        drug_name: "Cetirizine",
                        strength: "10mg",
                        dose: "1 tab",
                        frequency: "Night",
                        duration_days: 5,
                    },
                ],
            }),
        });

        expect(res.status).toBe(201);
        const data = (await res.json()) as { id: number; consultation_id: number };
        expect(data.id).toBe(70);
        expect(data.consultation_id).toBe(100);
    });

    test("POST /consultations/:id/prescriptions rejects invalid input with 400", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/prescriptions`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                items: [], // empty items
            }),
        });

        expect(res.status).toBe(400);
        const data = (await res.json()) as { error: { code: string } };
        expect(data.error.code).toBe("VALIDATION_FAILED");
    });

    test("POST /consultations/:id/prescriptions rejects patient role with 403 (RBAC)", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/prescriptions`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${patientToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                items: [
                    {
                        drug_name: "Cetirizine",
                        strength: "10mg",
                        dose: "1 tab",
                        frequency: "Night",
                        duration_days: 5,
                    },
                ],
            }),
        });

        expect(res.status).toBe(403);
    });

    test("GET /consultations/:id/history returns 200 with patient history", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/history`, {
            headers: { Authorization: `Bearer ${doctorToken}` },
        });

        expect(res.status).toBe(200);
        const data = (await res.json()) as { patient: { name: string } };
        expect(data.patient.name).toBe("Asha Rao");
        expect(createReadAudit).toHaveBeenCalledWith({
            data: expect.objectContaining({
                action: "MEDICAL_RECORD_READ",
                entity_type: "patients",
                entity_id: 42,
            }),
        });
    });

    test("POST /consultations/:id/amendments appends amendment to completed consultation (201)", async () => {
        const res = await fetch(`${baseUrl}/consultations/101/amendments`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                text: "Physiotherapy twice weekly scheduled.",
            }),
        });

        expect(res.status).toBe(201);
        const data = (await res.json()) as { id: number; author_name: string };
        expect(data.id).toBe(1);
        expect(data.author_name).toBe("Dr. Jane Smith");
    });

    test("POST /consultations/:id/amendments rejects blank text with 400", async () => {
        const res = await fetch(`${baseUrl}/consultations/101/amendments`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                text: "   ",
            }),
        });

        expect(res.status).toBe(400);
    });

    test("POST /consultations/:id/lab-orders orders lab tests (201)", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/lab-orders`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                test_ids: [10],
            }),
        });

        expect(res.status).toBe(201);
        const data = (await res.json()) as { id: number; items: Array<{ test_code: string }> };
        expect(data.id).toBe(50);
        expect(data.items).toHaveLength(1);
        expect(data.items[0]?.test_code).toBe("CBC-001");
    });

    test("POST /consultations/:id/lab-orders rejects empty test_ids with 400", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/lab-orders`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${doctorToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                test_ids: [],
            }),
        });

        expect(res.status).toBe(400);
    });

    test("POST /consultations/:id/lab-orders rejects patient role with 403 (RBAC)", async () => {
        const res = await fetch(`${baseUrl}/consultations/100/lab-orders`, {
            method: "POST",
            headers: {
                Authorization: `Bearer ${patientToken}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                test_ids: [10],
            }),
        });

        expect(res.status).toBe(403);
    });

    test("All endpoints reject unauthenticated requests with 401", async () => {
        const res = await fetch(`${baseUrl}/consultations/100`);
        expect(res.status).toBe(401);
    });
});
