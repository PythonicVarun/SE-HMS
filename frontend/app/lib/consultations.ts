import {
    amendmentResponseSchema,
    apiErrorResponseSchema,
    type ConsultationRequest,
    type ConsultationWorklistResponse,
    type CreatePrescriptionRequest,
    completeConsultationResponseSchema,
    consultationDetailResponseSchema,
    consultationRequestSchema,
    consultationResponseSchema,
    consultationWorklistResponseSchema,
    createAmendmentRequestSchema,
    createPrescriptionRequestSchema,
    patientClinicalHistoryResponseSchema,
    prescriptionResponseSchema,
    type UpdateConsultationRequest,
    updateConsultationRequestSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

const request = async <T>(path: string, schema: { parse: (value: unknown) => T }): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`);
    if (!response.ok) {
        let message = "The consultation request could not be completed.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback message when the API response is not JSON.
        }
        throw new Error(message);
    }
    return schema.parse(await response.json());
};

const send = async <T>(
    path: string,
    method: "POST" | "PATCH",
    body: unknown,
    schema: { parse: (value: unknown) => T },
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        let message = "The consultation request could not be completed.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback message when the API response is not JSON.
        }
        throw new Error(message);
    }
    return schema.parse(await response.json());
};

export const fetchConsultationWorklist = (): Promise<ConsultationWorklistResponse> =>
    request("/api/appointments", consultationWorklistResponseSchema);

export const fetchConsultation = (id: number) =>
    request(`/api/consultations/${id}`, consultationDetailResponseSchema);

export const fetchPatientClinicalHistory = (id: number) =>
    request(`/api/consultations/${id}/history`, patientClinicalHistoryResponseSchema);

export const openConsultation = (appointmentId: number, body: ConsultationRequest) =>
    send(
        `/api/appointments/${appointmentId}/consultation`,
        "POST",
        consultationRequestSchema.parse(body),
        consultationResponseSchema,
    );

export const saveConsultation = (id: number, body: UpdateConsultationRequest) =>
    send(
        `/api/consultations/${id}`,
        "PATCH",
        updateConsultationRequestSchema.parse(body),
        consultationResponseSchema,
    );

export const createPrescription = (id: number, body: CreatePrescriptionRequest) =>
    send(
        `/api/consultations/${id}/prescriptions`,
        "POST",
        createPrescriptionRequestSchema.parse(body),
        prescriptionResponseSchema,
    );

export const completeConsultation = (id: number) =>
    send(`/api/consultations/${id}/complete`, "POST", {}, completeConsultationResponseSchema);

export const appendConsultationAmendment = (id: number, text: string) =>
    send(
        `/api/consultations/${id}/amendments`,
        "POST",
        createAmendmentRequestSchema.parse({ text }),
        amendmentResponseSchema,
    );
