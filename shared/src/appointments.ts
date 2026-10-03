/**
 * Appointment contracts shared by the API and the client.
 *
 * HMS-58: Slot engine, booking atomicity, and overlap prevention.
 */
import { z } from "zod";

// ── Enums ───────────────────────────────────────────────────────────────────

export const appointmentStatusSchema = z.enum([
    "BOOKED",
    "CHECKED_IN",
    "IN_CONSULTATION",
    "COMPLETED",
    "CANCELLED",
    "NO_SHOW",
]);

export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

/**
 * Statuses that mean a slot is still occupied. Everything except CANCELLED.
 */
export const ACTIVE_APPOINTMENT_STATUSES = [
    "BOOKED",
    "CHECKED_IN",
    "IN_CONSULTATION",
    "COMPLETED",
    "NO_SHOW",
] as const satisfies readonly AppointmentStatus[];

// ── Available slots ─────────────────────────────────────────────────────────

export const availableSlotsQuerySchema = z.object({
    doctorId: z.coerce.number().int().positive(),
    date: z.iso.date(),
});

export type AvailableSlotsQuery = z.infer<typeof availableSlotsQuerySchema>;

export const slotSchema = z.object({
    startsAt: z.string(),
    endsAt: z.string(),
});

export type Slot = z.infer<typeof slotSchema>;

export const availableSlotsResponseSchema = z.object({
    slots: z.array(slotSchema),
});

export type AvailableSlotsResponse = z.infer<typeof availableSlotsResponseSchema>;

// ── Book appointment ────────────────────────────────────────────────────────

export const bookAppointmentRequestSchema = z.object({
    patientId: z.number().int().positive(),
    doctorId: z.number().int().positive(),
    startsAt: z.string().datetime({ offset: true }),
    reason: z.string().trim().max(500).optional(),
});

export type BookAppointmentRequest = z.infer<typeof bookAppointmentRequestSchema>;

export const bookAppointmentResponseSchema = z.object({
    id: z.number().int().positive(),
    startsAt: z.string(),
    endsAt: z.string(),
    status: appointmentStatusSchema,
});

export type BookAppointmentResponse = z.infer<typeof bookAppointmentResponseSchema>;
