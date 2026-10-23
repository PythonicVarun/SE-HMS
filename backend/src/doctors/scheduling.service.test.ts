// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { recordDoctorLeave, saveDoctorAvailability } from "./scheduling.service.js";

describe("recordDoctorLeave", () => {
    test("cancels booked appointments and notifies linked patient accounts atomically", async () => {
        const createLeave = mock(async () => ({
            id: 4,
            start_date: new Date("2026-10-10T00:00:00.000Z"),
            end_date: new Date("2026-10-11T00:00:00.000Z"),
            reason: "Conference",
        }));
        const updateAppointment = mock(async () => ({}));
        const createNotification = mock(async () => ({}));
        const appointment = {
            id: 12,
            starts_at: new Date("2026-10-10T08:30:00.000Z"),
            patients: { user_id: 31 },
        };
        const findAppointments = mock(async () => [appointment]);
        const tx = {
            doctor_leave: {
                findFirst: mock(async () => null),
                create: createLeave,
            },
            appointments: {
                findMany: findAppointments,
                update: updateAppointment,
            },
            audit_logs: { create: mock(async () => ({})) },
            notifications: { create: createNotification },
        };
        const prisma = {
            doctors: { findUnique: mock(async () => ({ id: 7 })) },
            $transaction: mock(async (callback: (client: typeof tx) => Promise<unknown>) =>
                callback(tx),
            ),
        } as unknown as PrismaClient;

        const result = await recordDoctorLeave(prisma, 22, {
            start_date: "2026-10-10",
            end_date: "2026-10-11",
            reason: "Conference",
        });

        expect(result.cancelled_appointments).toBe(1);
        expect(updateAppointment).toHaveBeenCalledWith({
            where: { id: 12 },
            data: {
                status: "CANCELLED",
                cancelled_at: expect.any(Date),
                cancellation_reason: "Doctor unavailable",
            },
        });
        expect(createNotification).toHaveBeenCalledWith({
            data: {
                user_id: 31,
                type: "APPOINTMENT_CANCELLED",
                title: "Appointment cancelled",
                body: expect.stringContaining("2026-10-10"),
            },
        });
        expect(findAppointments).toHaveBeenCalledWith({
            where: {
                doctor_id: 7,
                status: "BOOKED",
                starts_at: {
                    gte: new Date("2026-10-09T18:30:00.000Z"),
                    lt: new Date("2026-10-11T18:30:00.000Z"),
                },
            },
            select: {
                id: true,
                starts_at: true,
                patients: { select: { user_id: true } },
            },
            orderBy: { starts_at: "asc" },
        });
        expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
            isolationLevel: "Serializable",
        });
    });
});

describe("saveDoctorAvailability", () => {
    test("rejects overlapping schedules for the same effective dates", async () => {
        const create = mock(async () => ({}));
        const tx = {
            doctor_availability: {
                findMany: mock(async () => [
                    {
                        day_of_week: 1,
                        start_time: new Date("1970-01-01T09:00:00.000Z"),
                        end_time: new Date("1970-01-01T12:00:00.000Z"),
                        valid_from: new Date("2026-10-01T00:00:00.000Z"),
                        valid_to: null,
                    },
                ]),
                create,
            },
        };
        const prisma = {
            doctors: { findUnique: mock(async () => ({ id: 7 })) },
            $transaction: mock(async (callback: (client: typeof tx) => Promise<unknown>) =>
                callback(tx),
            ),
        } as unknown as PrismaClient;

        await expect(
            saveDoctorAvailability(prisma, 22, {
                day_of_week: 1,
                start_time: "11:00",
                end_time: "13:00",
                slot_duration_min: 20,
                valid_from: "2026-10-08",
            }),
        ).rejects.toMatchObject({ code: "AVAILABILITY_CONFLICT", status: 409 });
        expect(create).not.toHaveBeenCalled();
    });
});
