import {
    admissionResponseSchema,
    apiErrorResponseSchema,
    bedResponseSchema,
    type CreateAdmissionRequest,
    type CreateBedRequest,
    type CreateWardRequest,
    type DischargeAdmissionRequest,
    type UpdateBedRequest,
    type UpdateWardRequest,
    type WardListResponse,
    wardListResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class WardApiError extends Error {
    readonly status: number;
    readonly code: string | undefined;

    constructor(message: string, status: number, code?: string) {
        super(message);
        this.name = "WardApiError";
        this.status = status;
        this.code = code;
    }
}

const request = async <T>(
    path: string,
    init: RequestInit | undefined,
    schema: { parse: (value: unknown) => T },
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}/api${path}`, init);
    if (!response.ok) {
        let message = "The ward request could not be completed.";
        let code: string | undefined;
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) {
                message = parsed.data.error.message;
                code = parsed.data.error.code;
            }
        } catch {
            // Keep the status-specific message when the API has no JSON error body.
        }
        throw new WardApiError(message, response.status, code);
    }
    return schema.parse(await response.json());
};

const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
});

export const fetchWards = async (includeBeds = true): Promise<WardListResponse> =>
    request(`/wards?includeBeds=${String(includeBeds)}`, undefined, wardListResponseSchema);

export const createWard = async (body: CreateWardRequest) =>
    request("/wards", json(body), wardListResponseSchema.element);

export const updateWard = async (wardId: number, body: UpdateWardRequest) =>
    request(`/wards/${wardId}`, { ...json(body), method: "PATCH" }, wardListResponseSchema.element);

export const createBed = async (wardId: number, body: CreateBedRequest) =>
    request(`/wards/${wardId}/beds`, json(body), bedResponseSchema);

export const updateBed = async (bedId: number, body: UpdateBedRequest) =>
    request(`/wards/beds/${bedId}`, { ...json(body), method: "PATCH" }, bedResponseSchema);

export const createAdmission = async (body: CreateAdmissionRequest) =>
    request("/admissions", json(body), admissionResponseSchema);

export const dischargeAdmission = async (admissionId: number, body: DischargeAdmissionRequest) =>
    request(`/admissions/${admissionId}/discharge`, json(body), admissionResponseSchema);
