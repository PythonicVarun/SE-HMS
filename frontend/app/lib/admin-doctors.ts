import {
    type AdminDoctorListResponse,
    adminDoctorListResponseSchema,
    apiErrorResponseSchema,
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
