/**
 * HMS-58: Appointment slot engine and booking tests.
 *
 * Tests cover:
 *   - FR-APT-2: Slot derivation (basic, leave, existing appointments, past, cancelled, boundaries)
 *   - FR-APT-3: Atomic booking
 *   - FR-APT-4: Database slot exclusivity (partial unique index)
 *   - FR-APT-10: Patient overlap prevention
 *
 * These tests use mocked Prisma clients for unit-level tests and exercise the
 * service functions directly. Integration/concurrency tests that hit a real
 * PostgreSQL are in a separate file (service.integration.test.ts) if a
 * DATABASE_URL is available.
 */
// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { type appointment_status, Prisma, type PrismaClient } from "../generated/prisma/client.js";
import {
    bookAppointment,
    getAvailableSlots,
    PatientOverlapError,
    SlotUnavailableError,
} from "./service.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Create a TIME(6) value as a Date on 1970-01-01 UTC, matching Prisma's behavior. */
const time = (hours: number, minutes: number): Date =>
    new Date(Date.UTC(1970, 0, 1, hours, minutes, 0));

/**
 * Build a future date string "YYYY-MM-DD" that falls on the given day of week.
 * dow: 0=Sunday through 6=Saturday.
 */
const nextDateOnDow = (dow: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + 14); // push two weeks ahead so it's always in the future
    while (d.getDay() !== dow) {
        d.setDate(d.getDate() + 1);
    }
    return d.toISOString().slice(0, 10);
};

/** Build a mock availability record. */
const makeAvailability = (overrides: {
    id?: number;
    doctor_id?: number;
    day_of_week?: number;
    start_time?: Date;
    end_time?: Date;
    slot_duration_min?: number;
    valid_from?: Date;
    valid_to?: Date | null;
}) => ({
    id: overrides.id ?? 1,
    doctor_id: overrides.doctor_id ?? 1,
    day_of_week: overrides.day_of_week ?? 1,
    start_time: overrides.start_time ?? time(9, 0),
    end_time: overrides.end_time ?? time(12, 0),
    slot_duration_min: overrides.slot_duration_min ?? 30,
    valid_from: overrides.valid_from ?? new Date("2020-01-01"),
    valid_to: overrides.valid_to === undefined ? null : overrides.valid_to,
    created_at: new Date(),
    updated_at: new Date(),
});

type SlotAvailabilityFindManyArgs = NonNullable<
    Parameters<PrismaClient["doctor_availability"]["findMany"]>[0]
>;
type SlotAppointmentsFindManyArgs = NonNullable<
    Parameters<PrismaClient["appointments"]["findMany"]>[0]
>;

/**
 * Create a minimal mock PrismaClient for slot-generation tests.
 */
const createSlotMock = (opts: {
    doctorExists?: boolean;
    availabilities?: ReturnType<typeof makeAvailability>[];
    leaves?: Array<{ id: number }>;
    appointments?: Array<{
        starts_at: Date;
        status: appointment_status;
    }>;
}): PrismaClient => {
    return {
        doctors: {
            findUnique: mock(async () => (opts.doctorExists === false ? null : { id: 1 })),
        },
        doctor_availability: {
            findMany: mock(async (args: SlotAvailabilityFindManyArgs) => {
                const validFromFilter = args.where?.valid_from;
                const validFrom =
                    typeof validFromFilter === "object" &&
                    validFromFilter !== null &&
                    "lte" in validFromFilter &&
                    validFromFilter.lte instanceof Date
                        ? validFromFilter.lte
                        : undefined;
                const validToFilters = args.where?.OR;

                return (opts.availabilities ?? []).filter((availability) => {
                    if (validFrom !== undefined && availability.valid_from > validFrom) {
                        return false;
                    }

                    if (!Array.isArray(validToFilters)) {
                        return true;
                    }

                    return validToFilters.some((filter) => {
                        if (filter.valid_to === null) {
                            return availability.valid_to === null;
                        }

                        return (
                            availability.valid_to !== null &&
                            typeof filter.valid_to === "object" &&
                            filter.valid_to !== null &&
                            "gte" in filter.valid_to &&
                            filter.valid_to.gte instanceof Date &&
                            availability.valid_to >= filter.valid_to.gte
                        );
                    });
                });
            }),
        },
        doctor_leave: {
            findMany: mock(async () => opts.leaves ?? []),
        },
        appointments: {
            findMany: mock(async (args: SlotAppointmentsFindManyArgs) => {
                const statusFilter = args.where?.status;
                const includedStatuses =
                    typeof statusFilter === "object" &&
                    statusFilter !== null &&
                    "in" in statusFilter
                        ? statusFilter.in
                        : undefined;

                return (opts.appointments ?? [])
                    .filter(
                        (appointment) =>
                            !Array.isArray(includedStatuses) ||
                            includedStatuses.includes(appointment.status),
                    )
                    .map((appointment) => ({ starts_at: appointment.starts_at }));
            }),
        },
    } as unknown as PrismaClient;
};

/**
 * Create a mock PrismaClient for bookAppointment unit tests.
 */
const createBookingMock = (opts: {
    doctorExists?: boolean;
    patientExists?: boolean;
    availabilities?: ReturnType<typeof makeAvailability>[];
    leave?: { id: number } | null;
    overlappingAppointment?: { id: number } | null;
    uniqueViolationOnCreate?: boolean;
    onExecuteRaw?: (sql: string, ...args: unknown[]) => Promise<number>;
}): PrismaClient => {
    const txMock = {
        $executeRawUnsafe: mock(async (sql: string, ...args: unknown[]) => {
            if (opts.onExecuteRaw) {
                return opts.onExecuteRaw(sql, ...args);
            }
            return 1;
        }),
        appointments: {
            findFirst: mock(async () => opts.overlappingAppointment ?? null),
            create: mock(async (args: { data: { starts_at: Date; ends_at: Date } }) => {
                if (opts.uniqueViolationOnCreate) {
                    throw new Prisma.PrismaClientKnownRequestError(
                        "Unique constraint failed on uq_active_doctor_appointment",
                        { code: "P2002", clientVersion: "7.10.0" },
                    );
                }
                return {
                    id: 42,
                    starts_at: args.data.starts_at,
                    ends_at: args.data.ends_at,
                    status: "BOOKED" as const,
                };
            }),
        },
    };

    return {
        doctors: {
            findUnique: mock(async () => (opts.doctorExists === false ? null : { id: 1 })),
        },
        patients: {
            findUnique: mock(async () => (opts.patientExists === false ? null : { id: 10 })),
        },
        doctor_availability: {
            findMany: mock(
                async () =>
                    opts.availabilities ?? [
                        makeAvailability({
                            day_of_week: 1, // Monday
                            start_time: time(9, 0),
                            end_time: time(12, 0),
                            slot_duration_min: 30,
                        }),
                    ],
            ),
        },
        doctor_leave: {
            findFirst: mock(async () => opts.leave ?? null),
        },
        $transaction: mock(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaClient;
};

// ── TEST 1: Basic slot generation ───────────────────────────────────────────

describe("FR-APT-2: Slot derivation", () => {
    test("TEST 1 — generates correct candidate slots from 09:00–12:00 / 30min", async () => {
        const dow = 1; // Monday
        const date = nextDateOnDow(dow);

        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    start_time: time(9, 0),
                    end_time: time(12, 0),
                    slot_duration_min: 30,
                }),
            ],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });

        expect(slots.length).toBe(6);

        // Verify each slot's time-of-day in the startsAt string.
        const startHHMM = slots.map((s) => {
            const d = new Date(s.startsAt);
            const parts = new Intl.DateTimeFormat("en-US", {
                timeZone: "Asia/Kolkata",
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
            }).formatToParts(d);
            const h = parts.find((p) => p.type === "hour")?.value;
            const m = parts.find((p) => p.type === "minute")?.value;
            return `${h}:${m}`;
        });

        expect(startHHMM).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00", "11:30"]);

        // Verify each slot spans 30 minutes.
        for (const slot of slots) {
            const diff = new Date(slot.endsAt).getTime() - new Date(slot.startsAt).getTime();
            expect(diff).toBe(30 * 60 * 1000);
        }
    });

    // ── TEST 2: Leave exclusion ─────────────────────────────────────────────

    test("TEST 2 — leave covering the date removes all slots", async () => {
        const dow = 2; // Tuesday
        const date = nextDateOnDow(dow);

        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    start_time: time(9, 0),
                    end_time: time(12, 0),
                    slot_duration_min: 30,
                }),
            ],
            leaves: [{ id: 1 }],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });
        expect(slots.length).toBe(0);
    });

    // ── TEST 3: Existing appointment exclusion ──────────────────────────────

    test("TEST 3 — non-cancelled appointment at 10:00 removes that slot", async () => {
        const dow = 3; // Wednesday
        const date = nextDateOnDow(dow);

        // Build the start time for 10:00 IST on the target date.
        const tenAm = new Date(`${date}T10:00:00+05:30`);

        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    start_time: time(9, 0),
                    end_time: time(12, 0),
                    slot_duration_min: 30,
                }),
            ],
            appointments: [{ starts_at: tenAm, status: "BOOKED" }],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });

        // 10:00 should not appear.
        const startTimes = slots.map((s) => new Date(s.startsAt).getTime());
        expect(startTimes).not.toContain(tenAm.getTime());

        // 5 slots instead of 6.
        expect(slots.length).toBe(5);
    });

    // ── TEST 4: Cancelled appointment does not block slot ───────────────────

    test("TEST 4 — cancelled appointment at 10:00 does not block the slot", async () => {
        const dow = 4; // Thursday
        const date = nextDateOnDow(dow);
        const tenAm = new Date(`${date}T10:00:00+05:30`);

        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    start_time: time(9, 0),
                    end_time: time(12, 0),
                    slot_duration_min: 30,
                }),
            ],
            appointments: [{ starts_at: tenAm, status: "CANCELLED" }],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });
        expect(slots.length).toBe(6);
    });

    // ── TEST 5: Past slot exclusion ─────────────────────────────────────────

    test("TEST 5 — slots whose start time has passed are excluded", async () => {
        const HOSPITAL_TZ = "Asia/Kolkata";
        const now = new Date();

        // Get today's date in the hospital's timezone.
        const dateParts = new Intl.DateTimeFormat("en-CA", {
            timeZone: HOSPITAL_TZ,
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).formatToParts(now);

        const getPart = (type: string): string =>
            dateParts.find((part) => part.type === type)?.value ?? "";

        const today = `${getPart("year")}-${getPart("month")}-${getPart("day")}`;

        // Get today's day-of-week in the hospital's timezone.
        const weekday = new Intl.DateTimeFormat("en-US", {
            timeZone: HOSPITAL_TZ,
            weekday: "short",
        }).format(now);

        const todayDow: number = {
            Sun: 0,
            Mon: 1,
            Tue: 2,
            Wed: 3,
            Thu: 4,
            Fri: 5,
            Sat: 6,
        }[weekday]!;

        // Get the current hour in the hospital's timezone.
        const currentHour = Number(
            new Intl.DateTimeFormat("en-US", {
                timeZone: HOSPITAL_TZ,
                hour: "2-digit",
                hour12: false,
                hourCycle: "h23",
            }).format(now),
        );

        // Create availability from 00:00 to 23:30 so we can verify
        // that slots whose start time has already passed are excluded.
        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: todayDow,
                    start_time: time(0, 0),
                    end_time: time(23, 30),
                    slot_duration_min: 30,
                }),
            ],
        });

        const slots = await getAvailableSlots(prisma, {
            doctorId: 1,
            date: today,
        });

        // Every returned slot must start in the future.
        for (const slot of slots) {
            expect(new Date(slot.startsAt).getTime()).toBeGreaterThan(now.getTime());
        }

        // There should be at least one future slot unless it is already 23:00+
        // in the hospital's timezone.
        if (currentHour < 23) {
            expect(slots.length).toBeGreaterThan(0);
        }
    });

    // ── TEST 6: Availability effective dates ────────────────────────────────

    test("TEST 6 — availability outside valid_from/valid_to does not generate slots", async () => {
        const dow = 5; // Friday
        const date = nextDateOnDow(dow);

        // Availability expired yesterday.
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);

        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    valid_to: yesterday,
                }),
            ],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });
        expect(slots.length).toBe(0);
    });

    // ── TEST 7: Boundary — slot at exact end time ───────────────────────────

    test("TEST 7 — no slot created if it would exceed availability end time", async () => {
        const dow = 6; // Saturday
        const date = nextDateOnDow(dow);

        // 09:00–09:45, 30-min slots → only 09:00 is valid (09:30+30=10:00 > 09:45)
        const prisma = createSlotMock({
            availabilities: [
                makeAvailability({
                    day_of_week: dow,
                    start_time: time(9, 0),
                    end_time: time(9, 45),
                    slot_duration_min: 30,
                }),
            ],
        });

        const slots = await getAvailableSlots(prisma, { doctorId: 1, date });
        expect(slots.length).toBe(1);

        const startParts = new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        }).formatToParts(new Date(slots[0]!.startsAt));
        const h = startParts.find((p) => p.type === "hour")?.value;
        const m = startParts.find((p) => p.type === "minute")?.value;
        expect(`${h}:${m}`).toBe("09:00");
    });

    // ── Doctor not found ────────────────────────────────────────────────────

    test("returns 404 when doctor does not exist", async () => {
        const prisma = createSlotMock({ doctorExists: false });

        await expect(
            getAvailableSlots(prisma, { doctorId: 999, date: "2026-12-01" }),
        ).rejects.toThrow("Doctor not found");
    });
});

// ── FR-APT-3 / FR-APT-4 / FR-APT-10 domain error classes ──────────────────

describe("Domain error classes", () => {
    test("TEST 8/9 — SlotUnavailableError is a 409 with correct code", () => {
        const err = new SlotUnavailableError();
        expect(err.status).toBe(409);
        expect(err.code).toBe("SLOT_UNAVAILABLE");
        expect(err.message).toBe("That appointment slot is no longer available");
    });

    test("TEST 11 — PatientOverlapError is a 409 with correct code", () => {
        const err = new PatientOverlapError();
        expect(err.status).toBe(409);
        expect(err.code).toBe("PATIENT_OVERLAP");
        expect(err.message).toBe("You already have an active appointment at that time");
    });
});

// ── FR-APT-3 / FR-APT-4 / FR-APT-10: Booking unit tests ───────────────────

describe("FR-APT-3 / FR-APT-4 / FR-APT-10: bookAppointment unit tests", () => {
    const nextMonday = nextDateOnDow(1);
    const validStartsAt = `${nextMonday}T09:00:00+05:30`;

    test("throws 404 when doctor does not exist", async () => {
        const prisma = createBookingMock({ doctorExists: false });
        await expect(
            bookAppointment(prisma, {
                patientId: 10,
                doctorId: 999,
                startsAt: validStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow("Doctor not found");
    });

    test("throws 404 when patient does not exist", async () => {
        const prisma = createBookingMock({ patientExists: false });
        await expect(
            bookAppointment(prisma, {
                patientId: 999,
                doctorId: 1,
                startsAt: validStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow("Patient not found");
    });

    test("throws SlotUnavailableError when requested time does not match availability", async () => {
        const prisma = createBookingMock({});
        // 08:30 is outside the 09:00-12:00 window.
        const unalignedStartsAt = `${nextMonday}T08:30:00+05:30`;
        await expect(
            bookAppointment(prisma, {
                patientId: 10,
                doctorId: 1,
                startsAt: unalignedStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow(SlotUnavailableError);
    });

    test("throws SlotUnavailableError when slot is in the past", async () => {
        const prisma = createBookingMock({});
        const pastStartsAt = "2020-01-06T09:00:00+05:30"; // Monday in the past
        await expect(
            bookAppointment(prisma, {
                patientId: 10,
                doctorId: 1,
                startsAt: pastStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow("Cannot book a slot in the past");
    });

    test("throws SlotUnavailableError when doctor is on leave", async () => {
        const prisma = createBookingMock({ leave: { id: 1 } });
        await expect(
            bookAppointment(prisma, {
                patientId: 10,
                doctorId: 1,
                startsAt: validStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow("The doctor is on leave on this date");
    });

    test("FR-APT-10: throws PatientOverlapError when patient has overlapping appointment", async () => {
        const prisma = createBookingMock({
            overlappingAppointment: { id: 99 },
        });
        await expect(
            bookAppointment(prisma, {
                patientId: 10,
                doctorId: 1,
                startsAt: validStartsAt,
                bookedByUserId: 1,
            }),
        ).rejects.toThrow(PatientOverlapError);
    });

    test("FR-APT-4: converts Prisma P2002 unique violation to SlotUnavailableError (no 500 / no raw leak)", async () => {
        const prisma = createBookingMock({
            uniqueViolationOnCreate: true,
        });
        try {
            await bookAppointment(prisma, {
                patientId: 10,
                doctorId: 1,
                startsAt: validStartsAt,
                bookedByUserId: 1,
            });
            expect(true).toBe(false);
        } catch (error) {
            expect(error).toBeInstanceOf(SlotUnavailableError);
            const httpErr = error as SlotUnavailableError;
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("SLOT_UNAVAILABLE");
        }
    });

    test("FR-APT-3 / FR-APT-10: successfully books appointment and acquires advisory lock", async () => {
        let advisoryLockPatientId: unknown = null;
        const prisma = createBookingMock({
            onExecuteRaw: async (sql: string, ...args: unknown[]) => {
                if (sql.includes("pg_advisory_xact_lock")) {
                    advisoryLockPatientId = args[0];
                }
                return 1;
            },
        });

        const result = await bookAppointment(prisma, {
            patientId: 10,
            doctorId: 1,
            startsAt: validStartsAt,
            reason: "Routine checkup",
            bookedByUserId: 1,
        });

        expect(result.id).toBe(42);
        expect(result.status).toBe("BOOKED");
        expect(advisoryLockPatientId).toBe(10);
    });
});
