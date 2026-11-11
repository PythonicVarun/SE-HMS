import {
    type AvailableSlotsResponse,
    apiErrorResponseSchema,
    appointmentMutationResponseSchema,
    appointmentTransitionRequestSchema,
    availableSlotsQuerySchema,
    availableSlotsResponseSchema,
    type BookAppointmentRequest,
    type BookAppointmentResponse,
    bookAppointmentRequestSchema,
    bookAppointmentResponseSchema,
    cancelAppointmentRequestSchema,
    rescheduleAppointmentRequestSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export const fetchAvailableAppointmentSlots = async (
    doctorId: number,
    date: string,
): Promise<AvailableSlotsResponse> => {
    const query = availableSlotsQuerySchema.parse({ doctorId, date });
    const params = new URLSearchParams({ doctorId: String(query.doctorId), date: query.date });
    const response = await fetch(`${getApiBaseUrl()}/api/appointments/public-slots?${params}`);
    if (!response.ok) {
        let message = "Unable to load available appointment times.";
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Use the default message when the API response has no readable JSON body.
        }
        throw new Error(message);
    }
    return availableSlotsResponseSchema.parse(await response.json());
};

export const bookAppointment = async (
    input: BookAppointmentRequest,
): Promise<BookAppointmentResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/appointments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(bookAppointmentRequestSchema.parse(input)),
    });
    if (!response.ok) {
        let message = "Unable to book this appointment.";
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Use the default message when the API response has no readable JSON body.
        }
        throw new Error(message);
    }
    return bookAppointmentResponseSchema.parse(await response.json());
};

export const checkInAppointment = async (appointmentId: number): Promise<void> => {
    const response = await authFetch(
        `${getApiBaseUrl()}/api/appointments/${appointmentId}/status`,
        {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(
                appointmentTransitionRequestSchema.parse({ status: "CHECKED_IN" }),
            ),
        },
    );
    if (!response.ok) {
        let message = "Unable to update the appointment.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback when the response is not JSON.
        }
        throw new Error(message);
    }
    appointmentMutationResponseSchema.parse(await response.json());
};

const appointmentMutation = async (
    appointmentId: number,
    path: "cancel" | "reschedule",
    body: unknown,
): Promise<ReturnType<typeof appointmentMutationResponseSchema.parse>> => {
    const response = await authFetch(
        `${getApiBaseUrl()}/api/appointments/${appointmentId}/${path}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
        },
    );
    if (!response.ok) {
        let message = "Unable to update the appointment.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback when the response is not JSON.
        }
        throw new Error(message);
    }
    return appointmentMutationResponseSchema.parse(await response.json());
};

export const cancelAppointment = async (
    appointmentId: number,
    reason: string,
): Promise<ReturnType<typeof appointmentMutationResponseSchema.parse>> =>
    appointmentMutation(appointmentId, "cancel", cancelAppointmentRequestSchema.parse({ reason }));

export const rescheduleAppointment = async (
    appointmentId: number,
    doctorId: number,
    startsAt: string,
): Promise<ReturnType<typeof appointmentMutationResponseSchema.parse>> =>
    appointmentMutation(
        appointmentId,
        "reschedule",
        rescheduleAppointmentRequestSchema.parse({ doctorId, startsAt }),
    );
