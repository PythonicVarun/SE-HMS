import {
    apiErrorResponseSchema,
    type CreateLabOrderRequest,
    type CreateLabTestRequest,
    createLabOrderRequestSchema,
    createLabTestRequestSchema,
    type EnterLabResultsRequest,
    enterLabResultsRequestSchema,
    type LabTestResponse,
    labOrderQueueResponseSchema,
    labOrderResponseSchema,
    labTestListResponseSchema,
    labTestResponseSchema,
    type UpdateLabTestRequest,
    updateLabTestRequestSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

const request = async <T>(
    path: string,
    schema: { parse: (value: unknown) => T },
    init?: RequestInit,
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`, init);
    if (!response.ok) {
        let message = "The lab catalogue request could not be completed.";
        try {
            const error = apiErrorResponseSchema.safeParse(await response.json());
            if (error.success) message = error.data.error.message;
        } catch {
            // Keep the fallback when the response has no readable JSON body.
        }
        throw new Error(message);
    }
    return response.status === 204 ? (undefined as T) : schema.parse(await response.json());
};

const send = <T>(
    path: string,
    method: "POST" | "PATCH" | "DELETE",
    body: unknown,
    schema: { parse: (value: unknown) => T },
): Promise<T> =>
    request(path, schema, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

export const fetchLabTests = async (): Promise<LabTestResponse[]> =>
    (await request("/api/lab-tests", labTestListResponseSchema)).tests;

export const createLabTest = (input: CreateLabTestRequest): Promise<LabTestResponse> =>
    send("/api/lab-tests", "POST", createLabTestRequestSchema.parse(input), labTestResponseSchema);

export const updateLabTest = (id: number, input: UpdateLabTestRequest): Promise<LabTestResponse> =>
    send(
        `/api/lab-tests/${id}`,
        "PATCH",
        updateLabTestRequestSchema.parse(input),
        labTestResponseSchema,
    );

export const deactivateLabTest = (id: number): Promise<void> =>
    send(`/api/lab-tests/${id}`, "DELETE", undefined, { parse: () => undefined });

export const createConsultationLabOrder = (consultationId: number, input: CreateLabOrderRequest) =>
    request(`/api/lab-orders/consultations/${consultationId}`, labOrderResponseSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createLabOrderRequestSchema.parse(input)),
    });

export const fetchUnverifiedLabOrders = () =>
    request("/api/lab-orders", labOrderQueueResponseSchema);

export const collectLabSample = (id: number) =>
    send(`/api/lab-orders/${id}/collect`, "POST", {}, { parse: () => undefined });

export const enterLabResults = (id: number, input: EnterLabResultsRequest) =>
    request<void>(
        `/api/lab-orders/${id}/results`,
        { parse: () => undefined },
        {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(enterLabResultsRequestSchema.parse(input)),
        },
    );

export const verifyLabResults = (id: number) =>
    send(`/api/lab-orders/${id}/verify`, "POST", {}, { parse: () => undefined });
