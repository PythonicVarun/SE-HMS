import {
    apiErrorResponseSchema,
    type CreateLabTestRequest,
    createLabTestRequestSchema,
    type LabOrderQueueResponse,
    type LabTestListResponse,
    labOrderQueueResponseSchema,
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
        let message = "The laboratory request could not be completed.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback when the response is not JSON.
        }
        throw new Error(message);
    }
    if (response.status === 204) return schema.parse(undefined);
    return schema.parse(await response.json());
};

export const fetchLabTests = (): Promise<LabTestListResponse> =>
    request("/api/lab-tests", labTestListResponseSchema);

export const createLabTest = (input: CreateLabTestRequest) =>
    request("/api/lab-tests", labTestResponseSchema, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createLabTestRequestSchema.parse(input)),
    });

export const updateLabTest = (id: number, input: UpdateLabTestRequest) =>
    request(`/api/lab-tests/${id}`, labTestResponseSchema, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updateLabTestRequestSchema.parse(input)),
    });

export const deactivateLabTest = (id: number): Promise<void> =>
    request(`/api/lab-tests/${id}`, { parse: () => undefined }, { method: "DELETE" });

export const fetchLabOrders = (): Promise<LabOrderQueueResponse> =>
    request("/api/lab-orders", labOrderQueueResponseSchema);

export const collectLabSample = (id: number): Promise<void> =>
    request(`/api/lab-orders/${id}/collect`, { parse: () => undefined }, { method: "POST" });

export const enterLabResults = (
    id: number,
    items: LabOrderQueueResponse["orders"][number]["items"],
): Promise<void> =>
    request(
        `/api/lab-orders/${id}/results`,
        { parse: () => undefined },
        {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                items: items.map((item) => ({
                    id: item.id,
                    value: item.value ?? "",
                    unit: item.unit ?? "",
                    reference_range: item.reference_range,
                    report_file_url: item.report_file_url,
                })),
            }),
        },
    );

export const verifyLabResults = (id: number): Promise<void> =>
    request(`/api/lab-orders/${id}/verify`, { parse: () => undefined }, { method: "POST" });
