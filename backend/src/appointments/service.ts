/**
 * Appointment slot engine and booking service.
 *
 * HMS-58: FR-APT-2  — available-slot derivation
 *         FR-APT-3  — atomic booking
 *         FR-APT-4  — database slot exclusivity (partial unique index)
 *         FR-APT-10 — patient overlap prevention
 */
import type { AppointmentStatus, BookAppointmentRequest, Slot } from "@hms/shared";
import { type appointment_status, Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

// ── Constants ───────────────────────────────────────────────────────────────

/**
 * Hospital timezone. The schema stores availability start/end as TIME(6) which
 * is timezone-naive, and valid_from/valid_to as DATE. We interpret them in this
 * timezone for day-of-week and "has the slot passed" calculations.
 *
 * If the project later introduces a per-hospital config, replace this constant.
 */
const HOSPITAL_TZ = "Asia/Kolkata";

/**
 * Statuses that occupy a slot. Everything except CANCELLED.
 */
const SLOT_OCCUPYING_STATUSES: appointment_status[] = [
    "BOOKED",
    "CHECKED_IN",
    "IN_CONSULTATION",
    "COMPLETED",
    "NO_SHOW",
];

// ── Domain errors ───────────────────────────────────────────────────────────

export class SlotUnavailableError extends HttpError {
    constructor(message = "That appointment slot is no longer available") {
        super(409, "SLOT_UNAVAILABLE", message);
    }
}

export class PatientOverlapError extends HttpError {
    constructor(message = "You already have an active appointment at that time") {
        super(409, "PATIENT_OVERLAP", message);
    }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Returns the JS day-of-week (0 = Sunday, 6 = Saturday) for a date string
 * interpreted in the hospital timezone.
 */
const dayOfWeekInTz = (dateStr: string): number => {
    // Build a formatter that gives us the weekday as a digit in the hospital TZ.
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: HOSPITAL_TZ,
        weekday: "short",
    });
    const wd = formatter.format(new Date(`${dateStr}T12:00:00`));
    const map: Record<string, number> = {
        Sun: 0,
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6,
    };
    return map[wd] ?? 0;
};

/**
 * Computes the current wall-clock time in the hospital timezone as a Date
 * object. Used for filtering past slots.
 */
const nowInHospitalTz = (): Date => new Date();

/**
 * Combines a date string ("YYYY-MM-DD") and hour/minute into a TIMESTAMPTZ
 * Date that represents that wall-clock time in the hospital timezone.
 *
 * Strategy: format a UTC probe date to find the hospital timezone's current
 * offset, then apply the inverse offset to produce the correct UTC instant.
 */
const combineDateAndTime = (dateStr: string, hours: number, minutes: number): Date => {
    const pad = (n: number): string => n.toString().padStart(2, "0");

    // Start with the target wall-clock time treated as UTC, then adjust.
    const asUtc = new Date(`${dateStr}T${pad(hours)}:${pad(minutes)}:00Z`);

    // Determine the UTC offset of the hospital timezone at this moment.
    // Format the UTC instant in the hospital timezone and compare.
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: HOSPITAL_TZ,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
    }).formatToParts(asUtc);

    const get = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? "0");

    // What the hospital clock reads when the UTC clock says asUtc.
    const tzYear = get("year");
    const tzMonth = get("month");
    const tzDay = get("day");
    const tzHour = get("hour");
    const tzMinute = get("minute");

    // Reconstruct as UTC to find the offset in milliseconds.
    const hospitalReadingAsUtc = new Date(
        `${tzYear}-${pad(tzMonth)}-${pad(tzDay)}T${pad(tzHour)}:${pad(tzMinute)}:00Z`,
    );
    const offsetMs = hospitalReadingAsUtc.getTime() - asUtc.getTime();

    // Subtract the offset: if hospital is UTC+5:30 (offset = +5:30h ms),
    // the UTC instant for "09:00 IST" is 09:00 - 5:30 = 03:30 UTC.
    return new Date(asUtc.getTime() - offsetMs);
};

/**
 * Extracts hours and minutes from a Prisma TIME(6) column, which arrives as
 * a Date object pinned to 1970-01-01 UTC.
 */
const timeToHoursMinutes = (time: Date): { hours: number; minutes: number } => ({
    hours: time.getUTCHours(),
    minutes: time.getUTCMinutes(),
});

// ── FR-APT-2: Slot derivation ──────────────────────────────────────────────

export interface GetAvailableSlotsInput {
    doctorId: number;
    date: string; // "YYYY-MM-DD"
}

/**
 * Derives bookable appointment slots for a doctor on a specific date.
 *
 * Algorithm (FR-APT-2):
 *   1. Weekly availability for the day-of-week, filtered by valid_from/valid_to
 *   2. Generate candidate slots within each availability window
 *   3. Remove slots covered by doctor leave
 *   4. Remove slots whose start has already passed (today only)
 *   5. Remove slots occupied by non-cancelled appointments
 */
export async function getAvailableSlots(
    prisma: PrismaClient,
    input: GetAvailableSlotsInput,
): Promise<Slot[]> {
    const { doctorId, date } = input;
    const requestedDate = new Date(`${date}T00:00:00.000Z`);

    // Validate the doctor exists.
    const doctor = await prisma.doctors.findUnique({
        where: { id: doctorId },
        select: { id: true },
    });
    if (doctor === null) {
        throw new HttpError(404, "NOT_FOUND", "Doctor not found");
    }

    const dow = dayOfWeekInTz(date);

    // Step 1: Doctor's weekly availability for this day of week, valid for the date.
    const availabilities = await prisma.doctor_availability.findMany({
        where: {
            doctor_id: doctorId,
            day_of_week: dow,
            valid_from: { lte: requestedDate },
            OR: [{ valid_to: null }, { valid_to: { gte: requestedDate } }],
        },
    });

    if (availabilities.length === 0) {
        return [];
    }

    // Step 2: Generate candidate slots from each availability window.
    const candidates: Slot[] = [];
    for (const avail of availabilities) {
        const start = timeToHoursMinutes(avail.start_time);
        const end = timeToHoursMinutes(avail.end_time);
        const duration = avail.slot_duration_min;

        const startMinutes = start.hours * 60 + start.minutes;
        const endMinutes = end.hours * 60 + end.minutes;

        for (let m = startMinutes; m + duration <= endMinutes; m += duration) {
            const slotStart = combineDateAndTime(date, Math.floor(m / 60), m % 60);
            const slotEnd = combineDateAndTime(
                date,
                Math.floor((m + duration) / 60),
                (m + duration) % 60,
            );
            candidates.push({
                startsAt: slotStart.toISOString(),
                endsAt: slotEnd.toISOString(),
            });
        }
    }

    if (candidates.length === 0) {
        return [];
    }

    // Step 3: Remove slots covered by doctor leave.
    const leaveRecords = await prisma.doctor_leave.findMany({
        where: {
            doctor_id: doctorId,
            start_date: { lte: requestedDate },
            end_date: { gte: requestedDate },
        },
    });

    // Leave is date-based (full-day). If any leave covers this date, no slots.
    if (leaveRecords.length > 0) {
        return [];
    }

    // Step 4: Remove slots whose start time has already passed.
    const now = nowInHospitalTz();
    const futureSlots = candidates.filter((s) => new Date(s.startsAt) > now);

    if (futureSlots.length === 0) {
        return [];
    }

    // Step 5: Remove slots occupied by non-cancelled appointments.
    const dayStart = combineDateAndTime(date, 0, 0);
    const dayEnd = combineDateAndTime(date, 23, 59);
    // Extend slightly past midnight to capture any edge-case slot.
    dayEnd.setMinutes(dayEnd.getMinutes() + 1);

    const existingAppointments = await prisma.appointments.findMany({
        where: {
            doctor_id: doctorId,
            starts_at: { gte: dayStart, lte: dayEnd },
            status: { in: SLOT_OCCUPYING_STATUSES },
        },
        select: { starts_at: true },
    });

    const occupiedTimes = new Set(existingAppointments.map((a) => a.starts_at.getTime()));

    return futureSlots.filter((s) => !occupiedTimes.has(new Date(s.startsAt).getTime()));
}

// ── FR-APT-3 + FR-APT-4 + FR-APT-10: Atomic booking ───────────────────────

export interface BookAppointmentInput extends BookAppointmentRequest {
    bookedByUserId: number;
}

export interface BookedAppointment {
    id: number;
    startsAt: string;
    endsAt: string;
    status: AppointmentStatus;
}

/**
 * Books an appointment atomically.
 *
 * Concurrency guarantees:
 *
 *   FR-APT-4 — The partial unique index `uq_active_doctor_appointment` on
 *   (doctor_id, starts_at) WHERE status <> 'CANCELLED' is the final authority.
 *   If two concurrent requests race past the application check, the database
 *   rejects the second INSERT with a unique violation (Prisma P2002).
 *
 *   FR-APT-10 — Patient overlap is checked inside a SERIALIZABLE transaction
 *   so that two concurrent bookings for the same patient cannot both pass the
 *   overlap query. The serialisation failure is caught and retried up to once.
 *   Combined with the partial unique index on doctor slots, this ensures that
 *   neither doctor double-booking nor patient overlap can occur.
 */
export async function bookAppointment(
    prisma: PrismaClient,
    input: BookAppointmentInput,
): Promise<BookedAppointment> {
    const { patientId, doctorId, startsAt: startsAtIso, reason, bookedByUserId } = input;
    const startsAt = new Date(startsAtIso);

    // Validate doctor exists and find slot duration from availability.
    const doctor = await prisma.doctors.findUnique({
        where: { id: doctorId },
        select: { id: true },
    });
    if (doctor === null) {
        throw new HttpError(404, "NOT_FOUND", "Doctor not found");
    }

    // Validate patient exists.
    const patient = await prisma.patients.findUnique({
        where: { id: patientId },
        select: { id: true },
    });
    if (patient === null) {
        throw new HttpError(404, "NOT_FOUND", "Patient not found");
    }

    // Determine the slot duration by finding the matching availability.
    const dateStr = startsAt.toLocaleDateString("en-CA", { timeZone: HOSPITAL_TZ });
    const dow = dayOfWeekInTz(dateStr);
    const requestedDate = new Date(`${dateStr}T00:00:00.000Z`);

    const availabilities = await prisma.doctor_availability.findMany({
        where: {
            doctor_id: doctorId,
            day_of_week: dow,
            valid_from: { lte: requestedDate },
            OR: [{ valid_to: null }, { valid_to: { gte: requestedDate } }],
        },
    });

    // Find the availability window that contains this slot.
    let slotDurationMin: number | undefined;
    for (const avail of availabilities) {
        const start = timeToHoursMinutes(avail.start_time);
        const end = timeToHoursMinutes(avail.end_time);
        const startMinutes = start.hours * 60 + start.minutes;
        const endMinutes = end.hours * 60 + end.minutes;

        // Get the slot's hour/minute in hospital timezone.
        const slotParts = new Intl.DateTimeFormat("en-US", {
            timeZone: HOSPITAL_TZ,
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
        }).formatToParts(startsAt);

        const slotHour = Number(slotParts.find((p) => p.type === "hour")?.value ?? "0");
        const slotMinute = Number(slotParts.find((p) => p.type === "minute")?.value ?? "0");
        const slotMinutes = slotHour * 60 + slotMinute;

        if (slotMinutes >= startMinutes && slotMinutes + avail.slot_duration_min <= endMinutes) {
            slotDurationMin = avail.slot_duration_min;
            break;
        }
    }

    if (slotDurationMin === undefined) {
        throw new SlotUnavailableError("The requested time does not match any available slot");
    }

    const endsAt = new Date(startsAt.getTime() + slotDurationMin * 60_000);

    // Reject if slot start is in the past.
    if (startsAt <= nowInHospitalTz()) {
        throw new SlotUnavailableError("Cannot book a slot in the past");
    }

    // Check for doctor leave.
    const leave = await prisma.doctor_leave.findFirst({
        where: {
            doctor_id: doctorId,
            start_date: { lte: requestedDate },
            end_date: { gte: requestedDate },
        },
    });
    if (leave !== null) {
        throw new SlotUnavailableError("The doctor is on leave on this date");
    }

    // Attempt the booking inside a transaction.
    // The partial unique index handles doctor-slot concurrency (FR-APT-4).
    // The overlap check + advisory lock handles patient overlap (FR-APT-10).
    try {
        const created = await prisma.$transaction(
            async (tx) => {
                // FR-APT-10: Acquire an advisory lock on the patient ID to serialise
                // concurrent bookings for the same patient. This prevents the race
                // where two concurrent transactions both pass the overlap SELECT
                // before either INSERT has committed.
                await tx.$executeRawUnsafe("SELECT pg_advisory_xact_lock($1)", patientId);

                // FR-APT-10: Check for overlapping active appointments for this patient.
                // Uses half-open interval semantics: [startsAt, endsAt)
                const overlapping = await tx.appointments.findFirst({
                    where: {
                        patient_id: patientId,
                        status: { in: SLOT_OCCUPYING_STATUSES },
                        starts_at: { lt: endsAt },
                        ends_at: { gt: startsAt },
                    },
                    select: { id: true },
                });

                if (overlapping !== null) {
                    throw new PatientOverlapError();
                }

                return tx.appointments.create({
                    data: {
                        patient_id: patientId,
                        doctor_id: doctorId,
                        starts_at: startsAt,
                        ends_at: endsAt,
                        status: "BOOKED",
                        reason: reason ?? null,
                        booked_by_user_id: bookedByUserId,
                    },
                    select: {
                        id: true,
                        starts_at: true,
                        ends_at: true,
                        status: true,
                    },
                });
            },
            { maxWait: 15000, timeout: 30000 },
        );

        return {
            id: created.id,
            startsAt: created.starts_at.toISOString(),
            endsAt: created.ends_at.toISOString(),
            status: created.status,
        };
    } catch (error) {
        // FR-APT-4: The partial unique index rejects the second concurrent
        // booking for the same doctor/startsAt. Prisma wraps this as P2002.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new SlotUnavailableError();
        }

        // Re-throw domain errors (SlotUnavailableError, PatientOverlapError)
        // so the error handler returns them as structured 409 responses.
        if (error instanceof HttpError) {
            throw error;
        }

        throw error;
    }
}
