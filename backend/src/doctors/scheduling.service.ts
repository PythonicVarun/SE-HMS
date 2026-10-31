import type { DoctorAvailabilityRequest, DoctorLeaveRequest } from "@hms/shared";
import { recordAudit } from "../audit/service.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

const toDate = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
const localDayStart = (date: string): Date => new Date(`${date}T00:00:00+05:30`);
const toTime = (time: string): Date => new Date(`1970-01-01T${time}:00.000Z`);
const dateString = (date: Date): string => date.toISOString().slice(0, 10);
const timeString = (time: Date): string => time.toISOString().slice(11, 16);
const appointmentDateString = (date: Date): string =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date);

const getDoctorId = async (prisma: PrismaClient, userId: number): Promise<number> => {
    const doctor = await prisma.doctors.findUnique({
        where: { user_id: userId },
        select: { id: true },
    });

    if (doctor === null) {
        throw new HttpError(
            403,
            "DOCTOR_PROFILE_REQUIRED",
            "Your account is not linked to a doctor profile",
        );
    }

    return doctor.id;
};

const availabilityResponse = (availability: {
    id: number;
    day_of_week: number;
    start_time: Date;
    end_time: Date;
    slot_duration_min: number;
    valid_from: Date;
    valid_to: Date | null;
}) => ({
    id: availability.id,
    day_of_week: availability.day_of_week,
    start_time: timeString(availability.start_time),
    end_time: timeString(availability.end_time),
    slot_duration_min: availability.slot_duration_min,
    valid_from: dateString(availability.valid_from),
    valid_to: availability.valid_to === null ? null : dateString(availability.valid_to),
});

const leaveResponse = (leave: {
    id: number;
    start_date: Date;
    end_date: Date;
    reason: string | null;
}) => ({
    id: leave.id,
    start_date: dateString(leave.start_date),
    end_date: dateString(leave.end_date),
    reason: leave.reason,
});

const dateRangesOverlap = (
    firstStart: Date,
    firstEnd: Date | null,
    secondStart: Date,
    secondEnd: Date | null,
): boolean =>
    (firstEnd === null || secondStart <= firstEnd) &&
    (secondEnd === null || firstStart <= secondEnd);

const availabilityOverlaps = (
    existing: {
        day_of_week: number;
        start_time: Date;
        end_time: Date;
        valid_from: Date;
        valid_to: Date | null;
    },
    candidate: DoctorAvailabilityRequest,
): boolean =>
    existing.day_of_week === candidate.day_of_week &&
    dateRangesOverlap(
        existing.valid_from,
        existing.valid_to,
        toDate(candidate.valid_from),
        candidate.valid_to == null ? null : toDate(candidate.valid_to),
    ) &&
    toTime(candidate.start_time) < existing.end_time &&
    toTime(candidate.end_time) > existing.start_time;

export const listDoctorAvailability = async (prisma: PrismaClient, userId: number) => {
    const doctorId = await getDoctorId(prisma, userId);
    const records = await prisma.doctor_availability.findMany({
        where: { doctor_id: doctorId },
        orderBy: [{ day_of_week: "asc" }, { start_time: "asc" }, { valid_from: "asc" }],
    });

    return records.map(availabilityResponse);
};

export const saveDoctorAvailability = async (
    prisma: PrismaClient,
    userId: number,
    input: DoctorAvailabilityRequest,
    id?: number,
) => {
    const doctorId = await getDoctorId(prisma, userId);
    const data = {
        day_of_week: input.day_of_week,
        start_time: toTime(input.start_time),
        end_time: toTime(input.end_time),
        slot_duration_min: input.slot_duration_min,
        valid_from: toDate(input.valid_from),
        valid_to: input.valid_to == null ? null : toDate(input.valid_to),
    };

    return prisma.$transaction(
        async (tx) => {
            const existing = await tx.doctor_availability.findMany({
                where: { doctor_id: doctorId, ...(id === undefined ? {} : { id: { not: id } }) },
            });

            if (existing.some((record) => availabilityOverlaps(record, input))) {
                throw new HttpError(
                    409,
                    "AVAILABILITY_CONFLICT",
                    "This schedule overlaps an existing schedule",
                );
            }

            if (id === undefined) {
                const created = await tx.doctor_availability.create({
                    data: { doctor_id: doctorId, ...data },
                });
                return availabilityResponse(created);
            }

            const updated = await tx.doctor_availability.updateMany({
                where: { id, doctor_id: doctorId },
                data,
            });
            if (updated.count === 0) {
                throw new HttpError(404, "NOT_FOUND", "Availability schedule not found");
            }

            const record = await tx.doctor_availability.findFirstOrThrow({
                where: { id, doctor_id: doctorId },
            });
            return availabilityResponse(record);
        },
        { isolationLevel: "Serializable" },
    );
};

export const removeDoctorAvailability = async (
    prisma: PrismaClient,
    userId: number,
    id: number,
): Promise<void> => {
    const doctorId = await getDoctorId(prisma, userId);
    const removed = await prisma.doctor_availability.deleteMany({
        where: { id, doctor_id: doctorId },
    });

    if (removed.count === 0) {
        throw new HttpError(404, "NOT_FOUND", "Availability schedule not found");
    }
};

export const listDoctorLeave = async (prisma: PrismaClient, userId: number) => {
    const doctorId = await getDoctorId(prisma, userId);
    const records = await prisma.doctor_leave.findMany({
        where: { doctor_id: doctorId },
        orderBy: [{ start_date: "asc" }, { end_date: "asc" }],
    });

    return records.map(leaveResponse);
};

export const recordDoctorLeave = async (
    prisma: PrismaClient,
    userId: number,
    input: DoctorLeaveRequest,
    ipAddress?: string,
): Promise<{ leave: ReturnType<typeof leaveResponse>; cancelled_appointments: number }> => {
    const doctorId = await getDoctorId(prisma, userId);
    const startDate = toDate(input.start_date);
    const endDate = toDate(input.end_date);
    const appointmentStart = localDayStart(input.start_date);
    const appointmentEnd = localDayStart(input.end_date);
    appointmentEnd.setUTCDate(appointmentEnd.getUTCDate() + 1);

    return prisma.$transaction(
        async (tx) => {
            const conflict = await tx.doctor_leave.findFirst({
                where: {
                    doctor_id: doctorId,
                    start_date: { lte: endDate },
                    end_date: { gte: startDate },
                },
                select: { id: true },
            });

            if (conflict !== null) {
                throw new HttpError(
                    409,
                    "LEAVE_CONFLICT",
                    "This leave overlaps a recorded leave period",
                );
            }

            const leave = await tx.doctor_leave.create({
                data: {
                    doctor_id: doctorId,
                    start_date: startDate,
                    end_date: endDate,
                    reason: input.reason || null,
                },
            });
            await recordAudit(tx, {
                actorUserId: userId,
                action: "CREATE",
                entityType: "doctor_leave",
                entityId: leave.id,
                after: {
                    doctor_id: doctorId,
                    start_date: input.start_date,
                    end_date: input.end_date,
                },
                ipAddress,
            });
            const affected = await tx.appointments.findMany({
                where: {
                    doctor_id: doctorId,
                    status: "BOOKED",
                    starts_at: { gte: appointmentStart, lt: appointmentEnd },
                },
                select: {
                    id: true,
                    starts_at: true,
                    patients: { select: { user_id: true } },
                },
                orderBy: { starts_at: "asc" },
            });
            let cancelledAppointments = 0;

            for (const appointment of affected) {
                const cancelled = await tx.appointments.update({
                    where: { id: appointment.id },
                    data: {
                        status: "CANCELLED",
                        cancelled_at: new Date(),
                        cancellation_reason: "Doctor unavailable",
                    },
                });
                await recordAudit(tx, {
                    actorUserId: userId,
                    action: "UPDATE",
                    entityType: "appointments",
                    entityId: cancelled.id,
                    before: { status: "BOOKED" },
                    after: { status: "CANCELLED", cancellation_reason: "Doctor unavailable" },
                    ipAddress,
                });
                cancelledAppointments += 1;

                if (appointment.patients.user_id !== null) {
                    await tx.notifications.create({
                        data: {
                            user_id: appointment.patients.user_id,
                            type: "APPOINTMENT_CANCELLED",
                            title: "Appointment cancelled",
                            body: `Your appointment on ${appointmentDateString(appointment.starts_at)} was cancelled because your doctor is unavailable. Please book another time.`,
                        },
                    });
                }
            }

            return {
                leave: leaveResponse(leave),
                cancelled_appointments: cancelledAppointments,
            };
        },
        { isolationLevel: "Serializable" },
    );
};
