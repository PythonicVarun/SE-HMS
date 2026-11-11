// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { getPublicOverview } from "./service.js";

describe("getPublicOverview", () => {
    test("returns live counts and bounds today's appointments in the hospital timezone", async () => {
        const findMany = mock(async () => [
            {
                id: 2,
                name: "Cardiology",
                description: null,
                specialisations: [{ name: "Cardiology" }],
            },
        ]);
        const doctorCount = mock(async () => 3);
        const patientCount = mock(async () => 12);
        const appointmentCount = mock(async () => 4);
        const availableBedCount = mock(async () => 8);
        const prisma = {
            departments: { findMany },
            doctors: { count: doctorCount },
            patients: { count: patientCount },
            appointments: { count: appointmentCount },
            beds: { count: availableBedCount },
        } as unknown as PrismaClient;

        const result = await getPublicOverview(prisma, new Date("2026-10-31T20:00:00.000Z"));

        expect(result).toEqual({
            departments: [
                {
                    id: 2,
                    name: "Cardiology",
                    description: null,
                    specialisations: ["Cardiology"],
                },
            ],
            active_doctors: 3,
            registered_patients: 12,
            appointments_today: 4,
            available_beds: 8,
        });
        expect(appointmentCount).toHaveBeenCalledWith({
            where: {
                starts_at: {
                    gte: new Date("2026-11-01T00:00:00+05:30"),
                    lt: new Date("2026-11-02T00:00:00+05:30"),
                },
                status: { not: "CANCELLED" },
            },
        });
        expect(availableBedCount).toHaveBeenCalledWith({ where: { status: "AVAILABLE" } });
    });
});
