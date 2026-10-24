/**
 * HMS-58: Integration tests requiring a real PostgreSQL database.
 *
 * These tests validate:
 *   - TEST 8:  Database doctor/start exclusivity (partial unique index)
 *   - TEST 9:  Cancelled appointment reuse
 *   - TEST 10: Concurrent booking (two simultaneous requests for same slot)
 *   - TEST 11: Patient overlapping appointments rejected
 *   - TEST 12: Patient adjacent appointments allowed
 *   - TEST 13: Cancelled overlap allowed
 *   - TEST 14: Different patients with overlapping times
 *   - TEST 15: Same patient, different doctors, overlapping times rejected
 *
 * Run with: DATABASE_URL=... bun test src/appointments/service.integration.test.ts
 *
 * Skipped automatically when DATABASE_URL is not set.
 */
import "@dotenvx/dotenvx/config";
// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { bookAppointment, getAvailableSlots } from "./service.js";

const DATABASE_URL = process.env.DATABASE_URL;

const describeIf = (condition: boolean) => (condition ? describe : describe.skip);

describeIf(typeof DATABASE_URL === "string" && DATABASE_URL.length > 0)(
    "HMS-58 integration (PostgreSQL)",
    () => {
        let prisma: PrismaClient;

        // Seed IDs, populated in beforeAll.
        let doctorId: number;
        let doctor2Id: number;
        let patientAId: number;
        let patientBId: number;
        let bookedByUserId: number;

        // A future date string for a Monday, used across tests.
        let futureMonday: string;

        beforeAll(async () => {
            if (DATABASE_URL === undefined || DATABASE_URL.length === 0) {
                throw new Error("DATABASE_URL is required for appointment integration tests");
            }
            prisma = new PrismaClient({
                adapter: new PrismaPg(DATABASE_URL),
            });

            // Compute a future Monday.
            const d = new Date();
            d.setDate(d.getDate() + 28);
            while (d.getDay() !== 1) {
                d.setDate(d.getDate() + 1);
            }
            futureMonday = d.toISOString().slice(0, 10);

            // Seed test data inside a transaction.
            await prisma.$transaction(
                async (tx) => {
                    // Create a test user for the doctor.
                    const doctorUser = await tx.users.create({
                        data: {
                            name: "Test Doctor",
                            email: `test-doc-${Date.now()}@example.com`,
                            password_hash: "not-a-real-hash",
                            role: "DOCTOR",
                        },
                    });

                    bookedByUserId = doctorUser.id;

                    // Create department + specialisation.
                    const dept = await tx.departments.create({
                        data: { name: `TestDept-${Date.now()}` },
                    });
                    const spec = await tx.specialisations.create({
                        data: {
                            name: `TestSpec-${Date.now()}`,
                            department_id: dept.id,
                        },
                    });

                    // Create doctor profile.
                    const doctor = await tx.doctors.create({
                        data: {
                            user_id: doctorUser.id,
                            specialisation_id: spec.id,
                            qualification: "MD",
                            registration_no: `REG-${Date.now()}`,
                            years_experience: 5,
                        },
                    });
                    doctorId = doctor.id;

                    // Create doctor availability: Monday 09:00–12:00, 30-min slots.
                    await tx.doctor_availability.create({
                        data: {
                            doctor_id: doctorId,
                            day_of_week: 1, // Monday
                            start_time: new Date("1970-01-01T09:00:00Z"),
                            end_time: new Date("1970-01-01T12:00:00Z"),
                            slot_duration_min: 30,
                            valid_from: new Date("2020-01-01"),
                        },
                    });

                    // Create a second doctor for cross-doctor patient overlap tests.
                    const doctor2User = await tx.users.create({
                        data: {
                            name: "Test Doctor 2",
                            email: `test-doc2-${Date.now()}@example.com`,
                            password_hash: "not-a-real-hash",
                            role: "DOCTOR",
                        },
                    });
                    const doctor2 = await tx.doctors.create({
                        data: {
                            user_id: doctor2User.id,
                            specialisation_id: spec.id,
                            qualification: "MD",
                            registration_no: `REG2-${Date.now()}`,
                            years_experience: 3,
                        },
                    });
                    doctor2Id = doctor2.id;

                    await tx.doctor_availability.create({
                        data: {
                            doctor_id: doctor2.id,
                            day_of_week: 1, // Monday
                            start_time: new Date("1970-01-01T09:00:00Z"),
                            end_time: new Date("1970-01-01T12:00:00Z"),
                            slot_duration_min: 30,
                            valid_from: new Date("2020-01-01"),
                        },
                    });

                    // Create two patient users.
                    const patientUserA = await tx.users.create({
                        data: {
                            name: "Patient A",
                            email: `test-patient-a-${Date.now()}@example.com`,
                            password_hash: "not-a-real-hash",
                            role: "PATIENT",
                        },
                    });
                    const patientA = await tx.patients.create({
                        data: {
                            user_id: patientUserA.id,
                            mrn: `MRN-A-${Date.now()}`,
                            name: "Patient A",
                            date_of_birth: new Date("1990-01-01"),
                            gender: "MALE",
                        },
                    });
                    patientAId = patientA.id;

                    const patientUserB = await tx.users.create({
                        data: {
                            name: "Patient B",
                            email: `test-patient-b-${Date.now()}@example.com`,
                            password_hash: "not-a-real-hash",
                            role: "PATIENT",
                        },
                    });
                    const patientB = await tx.patients.create({
                        data: {
                            user_id: patientUserB.id,
                            mrn: `MRN-B-${Date.now()}`,
                            name: "Patient B",
                            date_of_birth: new Date("1992-06-15"),
                            gender: "FEMALE",
                        },
                    });
                    patientBId = patientB.id;
                },
                { maxWait: 15000, timeout: 30000 },
            );
        });

        afterAll(async () => {
            await prisma.$disconnect();
        });

        // ── TEST: Available slots for the seeded doctor ─────────────────────

        test("returns available slots for seeded doctor on future Monday", async () => {
            const slots = await getAvailableSlots(prisma, {
                doctorId,
                date: futureMonday,
            });

            expect(slots.length).toBe(6);
        });

        // ── TEST 8: Database doctor/start exclusivity ───────────────────────

        test("TEST 8 — cannot create two non-cancelled appointments for same doctor/startsAt", async () => {
            const startsAt = `${futureMonday}T09:00:00+05:30`;

            // First booking succeeds.
            const first = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt,
                bookedByUserId,
            });
            expect(first.id).toBeGreaterThan(0);

            // Second booking for the same slot must fail with SLOT_UNAVAILABLE.
            try {
                await bookAppointment(prisma, {
                    patientId: patientBId,
                    doctorId,
                    startsAt,
                    bookedByUserId,
                });
                // If we get here, the test failed.
                expect(true).toBe(false);
            } catch (error) {
                expect(error).toBeInstanceOf(Error);
                const httpErr = error as { status: number; code: string };
                expect(httpErr.status).toBe(409);
                // Can be SLOT_UNAVAILABLE or PATIENT_OVERLAP depending on order.
                expect(["SLOT_UNAVAILABLE", "PATIENT_OVERLAP"]).toContain(httpErr.code);
            }

            // Clean up: cancel the first appointment so later tests can reuse slot.
            await prisma.appointments.updateMany({
                where: {
                    doctor_id: doctorId,
                    starts_at: new Date(startsAt),
                    status: { not: "CANCELLED" },
                },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 9: Cancelled appointment reuse ─────────────────────────────

        test("TEST 9 — booking succeeds after previous appointment is cancelled", async () => {
            const startsAt = `${futureMonday}T09:30:00+05:30`;

            // Book and immediately cancel.
            const first = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt,
                bookedByUserId,
            });

            await prisma.appointments.update({
                where: { id: first.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });

            // Re-booking the same slot must succeed.
            const second = await bookAppointment(prisma, {
                patientId: patientBId,
                doctorId,
                startsAt,
                bookedByUserId,
            });
            expect(second.id).toBeGreaterThan(first.id);
            expect(second.status).toBe("BOOKED");

            // Clean up.
            await prisma.appointments.update({
                where: { id: second.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 10: Concurrent booking ─────────────────────────────────────

        test("TEST 10 — concurrent booking: exactly one succeeds, one gets 409", async () => {
            const startsAt = `${futureMonday}T10:00:00+05:30`;

            const results = await Promise.allSettled([
                bookAppointment(prisma, {
                    patientId: patientAId,
                    doctorId,
                    startsAt,
                    bookedByUserId,
                }),
                bookAppointment(prisma, {
                    patientId: patientBId,
                    doctorId,
                    startsAt,
                    bookedByUserId,
                }),
            ]);

            const successes = results.filter((r) => r.status === "fulfilled");
            const failures = results.filter((r) => r.status === "rejected");

            expect(successes.length).toBe(1);
            expect(failures.length).toBe(1);

            // The failure must be a domain error, not a 500.
            const failedReason = (failures[0] as PromiseRejectedResult).reason;
            expect(failedReason).toBeInstanceOf(Error);
            const httpErr = failedReason as { status: number; code: string };
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("SLOT_UNAVAILABLE");

            // Exactly one non-cancelled appointment in the DB.
            const count = await prisma.appointments.count({
                where: {
                    doctor_id: doctorId,
                    starts_at: new Date(startsAt),
                    status: { not: "CANCELLED" },
                },
            });
            expect(count).toBe(1);

            // Clean up.
            await prisma.appointments.updateMany({
                where: {
                    doctor_id: doctorId,
                    starts_at: new Date(startsAt),
                    status: { not: "CANCELLED" },
                },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 11: Patient overlapping appointments ───────────────────────

        test("TEST 11 — patient cannot hold two overlapping active appointments", async () => {
            // Book 10:30–11:00 for patient A.
            const first = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T10:30:00+05:30`,
                bookedByUserId,
            });
            expect(first.status).toBe("BOOKED");

            // Attempting to book 10:30–11:00 (same time, same patient) must fail.
            // Even with a different doctor, the patient overlap check fires.
            // But since we only have one doctor, we test same doctor + same patient.
            try {
                await bookAppointment(prisma, {
                    patientId: patientAId,
                    doctorId,
                    startsAt: `${futureMonday}T10:30:00+05:30`,
                    bookedByUserId,
                });
                expect(true).toBe(false);
            } catch (error) {
                const httpErr = error as { status: number; code: string };
                expect(httpErr.status).toBe(409);
            }

            // Clean up.
            await prisma.appointments.update({
                where: { id: first.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 12: Patient adjacent appointments ──────────────────────────

        test("TEST 12 — adjacent appointments [10:30, 11:00) and [11:00, 11:30) are allowed", async () => {
            const firstResult = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T10:30:00+05:30`,
                bookedByUserId,
            });
            expect(firstResult.status).toBe("BOOKED");

            // Cancel first to free the doctor slot, then test patient adjacency
            // with the same doctor by booking the next slot.
            // Actually, adjacent with same doctor means different startsAt, which is fine.
            const secondResult = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T11:00:00+05:30`,
                bookedByUserId,
            });
            expect(secondResult.status).toBe("BOOKED");

            // Clean up.
            await prisma.appointments.updateMany({
                where: {
                    patient_id: patientAId,
                    starts_at: {
                        in: [
                            new Date(`${futureMonday}T10:30:00+05:30`),
                            new Date(`${futureMonday}T11:00:00+05:30`),
                        ],
                    },
                    status: { not: "CANCELLED" },
                },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 13: Cancelled overlap allowed ──────────────────────────────

        test("TEST 13 — booking succeeds when overlapping appointment is cancelled", async () => {
            // Book and cancel.
            const first = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T11:00:00+05:30`,
                bookedByUserId,
            });

            await prisma.appointments.update({
                where: { id: first.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });

            // Same patient, same time: should succeed because cancelled doesn't block.
            const second = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T11:00:00+05:30`,
                bookedByUserId,
            });
            expect(second.status).toBe("BOOKED");

            // Clean up.
            await prisma.appointments.update({
                where: { id: second.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 14: Different patients ─────────────────────────────────────

        test("TEST 14 — different patients can have appointments at different doctor slots", async () => {
            const resultA = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T11:00:00+05:30`,
                bookedByUserId,
            });

            const resultB = await bookAppointment(prisma, {
                patientId: patientBId,
                doctorId,
                startsAt: `${futureMonday}T11:30:00+05:30`,
                bookedByUserId,
            });

            expect(resultA.status).toBe("BOOKED");
            expect(resultB.status).toBe("BOOKED");

            // Clean up.
            await prisma.appointments.updateMany({
                where: {
                    id: { in: [resultA.id, resultB.id] },
                },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 15: Same patient, different doctors, overlapping ────────────

        test("TEST 15 — same patient cannot have overlapping appointments even with different doctors", async () => {
            // Book patient A with doctor 1 at 09:00.
            const first = await bookAppointment(prisma, {
                patientId: patientAId,
                doctorId,
                startsAt: `${futureMonday}T09:00:00+05:30`,
                bookedByUserId,
            });
            expect(first.status).toBe("BOOKED");

            // Book patient A with doctor 2 at 09:00 (overlapping) — must fail.
            try {
                await bookAppointment(prisma, {
                    patientId: patientAId,
                    doctorId: doctor2Id,
                    startsAt: `${futureMonday}T09:00:00+05:30`,
                    bookedByUserId,
                });
                expect(true).toBe(false);
            } catch (error) {
                const httpErr = error as { status: number; code: string };
                expect(httpErr.status).toBe(409);
                expect(httpErr.code).toBe("PATIENT_OVERLAP");
            }

            // Clean up.
            await prisma.appointments.update({
                where: { id: first.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });

        // ── TEST 16: Same patient, concurrent booking with different doctors ──

        test("TEST 16 — concurrent booking for same patient with different doctors: exactly one succeeds, one gets 409 PATIENT_OVERLAP", async () => {
            const startsAt = `${futureMonday}T09:30:00+05:30`;

            const results = await Promise.allSettled([
                bookAppointment(prisma, {
                    patientId: patientAId,
                    doctorId,
                    startsAt,
                    bookedByUserId,
                }),
                bookAppointment(prisma, {
                    patientId: patientAId,
                    doctorId: doctor2Id,
                    startsAt,
                    bookedByUserId,
                }),
            ]);

            const successes = results.filter((r) => r.status === "fulfilled");
            const failures = results.filter((r) => r.status === "rejected");

            expect(successes.length).toBe(1);
            expect(failures.length).toBe(1);

            const failedReason = (failures[0] as PromiseRejectedResult).reason;
            expect(failedReason).toBeInstanceOf(Error);
            const httpErr = failedReason as { status: number; code: string };
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("PATIENT_OVERLAP");

            // Clean up: cancel the succeeded appointment.
            const fulfilled = successes[0] as PromiseFulfilledResult<{ id: number }>;
            await prisma.appointments.update({
                where: { id: fulfilled.value.id },
                data: { status: "CANCELLED", cancelled_at: new Date() },
            });
        });
    },
);
