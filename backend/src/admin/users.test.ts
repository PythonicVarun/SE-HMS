// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import { createApp } from "../app.js";
import { signAccessToken } from "../auth/tokens.js";
import type { PrismaClient } from "../generated/prisma/client.js";

const config = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("admin user role management", () => {
    let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
    let baseUrl: string;
    const findUnique = mock(async ({ where }: { where: { id: number } }) => {
        if (where.id === 8) {
            return { role: "RECEPTIONIST" as const, status: "ACTIVE" as const };
        }
        return { role: "ADMIN" as const, status: "ACTIVE" as const };
    });
    const findMany = mock(async () => [
        {
            id: 21,
            name: "Synthetic Patient",
            email: "patient@example.test",
            role: "PATIENT" as const,
            status: "ACTIVE" as const,
            created_at: new Date("2026-10-12T10:30:00.000Z"),
            patients: { id: 14 },
            doctors: null,
            admins: null,
        },
    ]);
    const update = mock(async ({ data }: { data: { role: string } }) => ({
        id: 21,
        role: data.role,
    }));
    const createAdmin = mock(async () => ({}));
    const transaction = async <T>(
        callback: (tx: Record<string, unknown>) => Promise<T>,
    ): Promise<T> =>
        callback({
            users: {
                findUnique: async () => ({
                    id: 21,
                    role: "PATIENT" as const,
                    doctors: null,
                    admins: null,
                }),
                update,
            },
            specialisations: { findUnique: async () => ({ id: 3 }) },
            doctors: {
                findUnique: async () => null,
                create: async () => ({ id: 31 }),
            },
            admins: { create: createAdmin },
            audit_logs: { create: async () => ({}) },
        });

    beforeAll(() => {
        const app = createApp({
            prisma: {
                users: { findUnique, findMany },
                $transaction: transaction,
                audit_logs: { create: async () => ({}) },
                login_attempts: { create: async () => ({}) },
                refresh_tokens: { updateMany: async () => ({}) },
            } as unknown as PrismaClient,
            authConfig: config,
        });
        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
    });

    afterAll(() => server?.close());

    const request = async (path: string, init?: RequestInit): Promise<Response> =>
        fetch(`${baseUrl}${path}`, {
            ...init,
            headers: {
                Authorization: `Bearer ${signAccessToken({ userId: 9, role: "ADMIN" }, config)}`,
                "Content-Type": "application/json",
                ...init?.headers,
            },
        });

    test("lists the stable patient profile identifier", async () => {
        const response = await request("/admin/users");

        expect(response.status).toBe(200);
        expect(await response.json()).toMatchObject({
            users: [{ id: 21, patient_id: 14, has_patient_profile: true }],
        });
    });

    test("updates a patient's role through the registered endpoint", async () => {
        const response = await request("/admin/users/21/role", {
            method: "PATCH",
            body: JSON.stringify({ role: "RECEPTIONIST" }),
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ id: 21, role: "RECEPTIONIST" });
        expect(update).toHaveBeenCalled();
    });

    test("rejects non-admin users", async () => {
        const response = await fetch(`${baseUrl}/admin/users`, {
            headers: {
                Authorization: `Bearer ${signAccessToken({ userId: 8, role: "RECEPTIONIST" }, config)}`,
            },
        });

        expect(response.status).toBe(403);
    });

    test("creates a doctor profile when promoting a patient to Doctor", async () => {
        const response = await request("/admin/users/21/role", {
            method: "PATCH",
            body: JSON.stringify({
                role: "DOCTOR",
                doctor_profile: {
                    specialisation_id: 3,
                    qualification: "MBBS",
                    registration_no: "REG-21",
                    years_experience: 2,
                    consultation_fee_minor: 50000,
                },
            }),
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ id: 21, role: "DOCTOR" });
    });

    test("creates an admin profile when promoting a patient to Admin", async () => {
        const response = await request("/admin/users/21/role", {
            method: "PATCH",
            body: JSON.stringify({ role: "ADMIN" }),
        });

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ id: 21, role: "ADMIN" });
        expect(createAdmin).toHaveBeenCalledWith({
            data: {
                user_id: 21,
                employee_id: "ADM-21",
                designation: "Administrator",
            },
        });
    });

    test("blocks non-admin role updates", async () => {
        const response = await fetch(`${baseUrl}/admin/users/21/role`, {
            method: "PATCH",
            headers: {
                Authorization: `Bearer ${signAccessToken(
                    { userId: 8, role: "RECEPTIONIST" },
                    config,
                )}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ role: "ADMIN" }),
        });

        expect(response.status).toBe(403);
    });
});
