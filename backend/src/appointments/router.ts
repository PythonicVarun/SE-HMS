/**
 * Appointment routes.
 *
 * HMS-58: slot query and booking endpoints.
 */
import {
    availableSlotsQuerySchema,
    availableSlotsResponseSchema,
    bookAppointmentRequestSchema,
    bookAppointmentResponseSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import { bookAppointment, getAvailableSlots } from "./service.js";

export const createAppointmentRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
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

            const slots = await getAvailableSlots(prisma, {
                doctorId: parsed.data.doctorId,
                date: parsed.data.date,
            });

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

            const result = await bookAppointment(prisma, {
                ...parsed.data,
                bookedByUserId: res.locals.authenticatedUser.userId,
            });

            res.status(201).json(bookAppointmentResponseSchema.parse(result));
        },
    );

    return router;
};
