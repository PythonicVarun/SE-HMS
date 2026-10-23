/**
 * Appointment routes.
 *
 * HMS-58: slot query and booking endpoints.
 */
import {
    appointmentMutationResponseSchema,
    appointmentTransitionRequestSchema,
    availableSlotsQuerySchema,
    availableSlotsResponseSchema,
    bookAppointmentRequestSchema,
    bookAppointmentResponseSchema,
    cancelAppointmentRequestSchema,
    rescheduleAppointmentRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { notifyAppointmentEmail } from "../notifications/email.js";
import type { AppointmentConfig } from "./config.js";
import {
    bookAppointment,
    cancelAppointment,
    getAvailableSlots,
    rescheduleAppointment,
    transitionAppointment,
} from "./service.js";

const appointmentIdFrom = (value: string | string[] | undefined): number => {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        throw new HttpError(400, "VALIDATION_FAILED", "Provide a valid appointment ID");
    }
    return id;
};

const patientIdForUser = async (prisma: PrismaClient, userId: number): Promise<number> => {
    const patient = await prisma.patients.findUnique({
        where: { user_id: userId },
        select: { id: true },
    });
    if (patient === null) {
        throw new HttpError(404, "NOT_FOUND", "Patient record not found");
    }
    return patient.id;
};

const requireAttendingDoctor = async (
    prisma: PrismaClient,
    appointmentId: number,
    userId: number,
): Promise<void> => {
    const [appointment, doctor] = await Promise.all([
        prisma.appointments.findUnique({
            where: { id: appointmentId },
            select: { doctor_id: true },
        }),
        prisma.doctors.findUnique({ where: { user_id: userId }, select: { id: true } }),
    ]);
    if (appointment === null) {
        throw new HttpError(404, "NOT_FOUND", "Appointment not found");
    }
    if (doctor === null || appointment.doctor_id !== doctor.id) {
        throw new HttpError(
            403,
            "FORBIDDEN",
            "Only the attending doctor can manage this appointment",
        );
    }
};

export const createAppointmentRouter = (
    prisma: PrismaClient,
    authConfig: AuthConfig,
    config: AppointmentConfig,
): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    /**
     * GET /appointments/slots?doctorId=N&date=YYYY-MM-DD
     *
     * Returns available appointment slots for a doctor on a specific date.
     * Readable by anyone with appointment read permission.
     */
    router.get(
        "/slots",
        requirePermission("appointment", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = availableSlotsQuerySchema.safeParse(req.query);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Provide a valid doctorId and date (YYYY-MM-DD)",
                );
            }

            const slots = await getAvailableSlots(
                prisma,
                {
                    doctorId: parsed.data.doctorId,
                    date: parsed.data.date,
                },
                config,
            );

            res.json(availableSlotsResponseSchema.parse({ slots }));
        },
    );

    /**
     * POST /appointments
     *
     * Books an appointment. Requires appointment write permission.
     */
    router.post(
        "/",
        requirePermission("appointment", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = bookAppointmentRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Check the appointment details you entered",
                );
            }

            const user = res.locals.authenticatedUser;
            if (
                user.role === "DOCTOR" ||
                user.role === "LAB_TECHNICIAN" ||
                user.role === "PHARMACIST"
            ) {
                throw new HttpError(403, "FORBIDDEN", "You cannot book appointments");
            }
            if (
                user.role === "PATIENT" &&
                (await patientIdForUser(prisma, user.userId)) !== parsed.data.patientId
            ) {
                throw new HttpError(
                    403,
                    "FORBIDDEN",
                    "Patients can only book appointments for themselves",
                );
            }
            const result = await bookAppointment(
                prisma,
                {
                    ...parsed.data,
                    bookedByUserId: user.userId,
                    ipAddress: req.ip,
                },
                config,
            );

            await notifyAppointmentEmail(prisma, authConfig, result.id, "confirmed");
            res.status(201).json(bookAppointmentResponseSchema.parse(result));
        },
    );

    router.patch("/:appointmentId/status", async (req: Request, res: Response): Promise<void> => {
        const appointmentId = appointmentIdFrom(req.params.appointmentId);
        const parsed = appointmentTransitionRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Provide a valid appointment status");
        }
        const user = res.locals.authenticatedUser;
        if (user.role === "DOCTOR") {
            if (parsed.data.status === "CHECKED_IN") {
                throw new HttpError(403, "FORBIDDEN", "Receptionists check patients in");
            }
            await requireAttendingDoctor(prisma, appointmentId, user.userId);
        } else if (user.role === "RECEPTIONIST") {
            if (!["CHECKED_IN", "NO_SHOW"].includes(parsed.data.status)) {
                throw new HttpError(
                    403,
                    "FORBIDDEN",
                    "Receptionists can check in patients or record no-shows",
                );
            }
        } else {
            throw new HttpError(
                403,
                "FORBIDDEN",
                "Only receptionists and doctors can change appointment status",
            );
        }
        const result = await transitionAppointment(
            prisma,
            appointmentId,
            parsed.data.status,
            user.userId,
            req.ip,
        );
        res.json(appointmentMutationResponseSchema.parse(result));
    });

    router.post("/:appointmentId/cancel", async (req: Request, res: Response): Promise<void> => {
        const appointmentId = appointmentIdFrom(req.params.appointmentId);
        const parsed = cancelAppointmentRequestSchema.safeParse(req.body);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "A cancellation reason is required");
        }
        const user = res.locals.authenticatedUser;
        let patientId: number | undefined;
        if (user.role === "PATIENT") {
            patientId = await patientIdForUser(prisma, user.userId);
        } else if (user.role === "DOCTOR") {
            await requireAttendingDoctor(prisma, appointmentId, user.userId);
        } else if (user.role !== "RECEPTIONIST") {
            throw new HttpError(
                403,
                "FORBIDDEN",
                "Only patients, receptionists and attending doctors can cancel",
            );
        }
        const result = await cancelAppointment(prisma, {
            appointmentId,
            reason: parsed.data.reason,
            actorUserId: user.userId,
            ipAddress: req.ip,
            ...(patientId === undefined ? {} : { patientId }),
            config,
        });
        await notifyAppointmentEmail(prisma, authConfig, result.id, "cancelled");
        res.json(appointmentMutationResponseSchema.parse(result));
    });

    router.post(
        "/:appointmentId/reschedule",
        async (req: Request, res: Response): Promise<void> => {
            const appointmentId = appointmentIdFrom(req.params.appointmentId);
            const parsed = rescheduleAppointmentRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the new appointment details");
            }
            const user = res.locals.authenticatedUser;
            let patientId: number;
            if (user.role === "PATIENT") {
                patientId = await patientIdForUser(prisma, user.userId);
            } else if (user.role === "RECEPTIONIST") {
                const original = await prisma.appointments.findUnique({
                    where: { id: appointmentId },
                    select: { patient_id: true },
                });
                if (original === null) {
                    throw new HttpError(404, "NOT_FOUND", "Appointment not found");
                }
                patientId = original.patient_id;
            } else {
                throw new HttpError(
                    403,
                    "FORBIDDEN",
                    "Only patients and receptionists can reschedule",
                );
            }
            const result = await rescheduleAppointment(
                prisma,
                {
                    ...parsed.data,
                    patientId,
                    appointmentId,
                    bookedByUserId: user.userId,
                    ipAddress: req.ip,
                    ...(user.role === "PATIENT" ? { enforceCancellationCutoff: true } : {}),
                },
                config,
            );
            await notifyAppointmentEmail(prisma, authConfig, result.id, "rescheduled");
            res.status(201).json(appointmentMutationResponseSchema.parse(result));
        },
    );

    return router;
};
