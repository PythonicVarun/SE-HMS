import {
    type AdminDoctorListResponse,
    adminDoctorListResponseSchema,
    apiErrorResponseSchema,
    createDoctorRequestSchema,
    createDoctorResponseSchema,
    createStaffRequestSchema,
    createStaffResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class AdminDoctorApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "AdminDoctorApiError";
        this.status = status;
    }
}

export const fetchAdminDoctors = async (
    query: URLSearchParams,
): Promise<AdminDoctorListResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/admin/doctors?${query.toString()}`);

    if (!response.ok) {
        let message = "Unable to load doctor records";

        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) {
                message = parsed.data.error.message;
            }
        } catch {
            // The API response did not contain a readable error body.
        }

        throw new AdminDoctorApiError(message, response.status);
    }

    const body: unknown = await response.json();
    return adminDoctorListResponseSchema.parse(body);
};

const parseErrorMessage = async (response: Response, fallback: string): Promise<string> => {
    try {
        const body: unknown = await response.json();
        const parsed = apiErrorResponseSchema.safeParse(body);
        if (parsed.success) {
            return parsed.data.error.message;
        }
    } catch {
        return fallback;
    }
    return fallback;
};

const postAdminRequest = async <T>(
    path: string,
    body: unknown,
    schema: { parse: (value: unknown) => T },
    fallback: string,
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        throw new AdminDoctorApiError(await parseErrorMessage(response, fallback), response.status);
    }

    return schema.parse(await response.json());
};

export const createDoctorAccount = async (
    input: Omit<import("@hms/shared").CreateStaffRequest, "role">,
): Promise<import("@hms/shared").CreateStaffResponse> =>
    postAdminRequest(
        "/api/admin/accounts",
        createStaffRequestSchema.parse({ ...input, role: "DOCTOR" }),
        createStaffResponseSchema,
        "Unable to create the doctor account",
    );

export const createDoctorProfile = async (
    input: import("@hms/shared").CreateDoctorRequest,
): Promise<import("@hms/shared").CreateDoctorResponse> =>
    postAdminRequest(
        "/api/admin/doctors",
        createDoctorRequestSchema.parse(input),
        createDoctorResponseSchema,
        "Unable to create the doctor profile",
    );
