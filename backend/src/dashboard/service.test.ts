// @ts-expect-error Bun's test module is available when running the test with Bun.
import { expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { getRoleDashboard } from "./service.js";

const today = new Date("2026-11-01T06:00:00.000Z");

test("doctor dashboard scopes today's schedule, check-ins, and follow-ups to the linked doctor", async () => {
    const prisma = {
        doctors: { findUnique: mock(async () => ({ id: 3 })) },
        appointments: {
            findMany: mock(async () => [
                {
                    id: 10,
                    starts_at: new Date("2026-11-01T05:00:00.000Z"),
                    status: "CHECKED_IN",
                    patients: { name: "Synthetic Patient" },
                },
            ]),
        },
        consultations: {
            findMany: mock(async () => [
                { id: 12, appointments: { patients: { name: "Synthetic Patient" } } },
            ]),
        },
        lab_orders: { count: mock(async () => 2) },
    } as unknown as PrismaClient;

    const result = await getRoleDashboard(prisma, { userId: 7, role: "DOCTOR" }, today);

    expect(result).toEqual({
        role: "DOCTOR",
        today_appointments: [
            {
                id: 10,
                starts_at: "2026-11-01T05:00:00.000Z",
                status: "CHECKED_IN",
                patient_name: "Synthetic Patient",
            },
        ],
        week_appointments: [
            {
                id: 10,
                starts_at: "2026-11-01T05:00:00.000Z",
                status: "CHECKED_IN",
                patient_name: "Synthetic Patient",
            },
        ],
        checked_in: [
            {
                id: 10,
                starts_at: "2026-11-01T05:00:00.000Z",
                status: "CHECKED_IN",
                patient_name: "Synthetic Patient",
            },
        ],
        follow_ups_due: [{ consultation_id: 12, patient_name: "Synthetic Patient" }],
        pending_lab_results: 2,
    });
});

test("receptionist dashboard returns all-doctor appointments, beds, and unpaid balances", async () => {
    const prisma = {
        appointments: {
            findMany: mock(async () => [
                {
                    id: 10,
                    starts_at: new Date("2026-11-01T05:00:00.000Z"),
                    status: "BOOKED",
                    patients: { name: "Synthetic Patient" },
                    doctors: { users: { name: "Dr. Synthetic" } },
                },
            ]),
        },
        beds: { count: mock(async (query?: { where?: { status: string } }) => (query ? 4 : 10)) },
        invoices: {
            findMany: mock(async () => [
                {
                    id: 20,
                    number: "HMS-SYNTH-20",
                    total_minor: 1000n,
                    patients: { name: "Synthetic Patient" },
                    payments: [{ amount_minor: 250n }],
                },
            ]),
        },
    } as unknown as PrismaClient;

    const result = await getRoleDashboard(prisma, { userId: 8, role: "RECEPTIONIST" }, today);

    expect(result).toMatchObject({
        role: "RECEPTIONIST",
        available_beds: 4,
        total_beds: 10,
        check_in_queue: [{ id: 10, doctor_name: "Dr. Synthetic" }],
        unpaid_invoices: [{ number: "HMS-SYNTH-20", outstanding_minor: "750" }],
    });
});

test("admin dashboard fills missing appointment days and returns aggregate metrics", async () => {
    const prisma = {
        $queryRaw: mock(async () => [{ date: "2026-10-30", count: 3 }]),
        beds: { count: mock(async (query?: { where?: { status: string } }) => (query ? 6 : 10)) },
        payments: { aggregate: mock(async () => ({ _sum: { amount_minor: 12345n } })) },
        users: { count: mock(async () => 9) },
    } as unknown as PrismaClient;

    const result = await getRoleDashboard(prisma, { userId: 9, role: "ADMIN" }, today);

    expect(result).toMatchObject({
        role: "ADMIN",
        appointment_volume: [
            { date: "2026-10-26", count: 0 },
            { date: "2026-10-27", count: 0 },
            { date: "2026-10-28", count: 0 },
            { date: "2026-10-29", count: 0 },
            { date: "2026-10-30", count: 3 },
            { date: "2026-10-31", count: 0 },
            { date: "2026-11-01", count: 0 },
        ],
        occupied_beds: 6,
        total_beds: 10,
        revenue_minor: "12345",
        active_users: 9,
    });
});
