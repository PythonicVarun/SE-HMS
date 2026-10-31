import {
    type AdminUserListResponse,
    adminUserListResponseSchema,
    apiErrorResponseSchema,
    type UpdateUserRoleRequest,
    type UpdateUserRoleResponse,
    updateUserRoleResponseSchema,
    updateUserRoleSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class AdminUserApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "AdminUserApiError";
        this.status = status;
    }
}

const errorMessage = async (response: Response, fallback: string): Promise<string> => {
    try {
        const parsed = apiErrorResponseSchema.safeParse(await response.json());
        if (parsed.success) {
            return parsed.data.error.message;
        }
    } catch {
        // The API response did not contain a readable error body.
    }
    return fallback;
};

export const fetchAdminUsers = async (): Promise<AdminUserListResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/admin/users`);
    if (!response.ok) {
        throw new AdminUserApiError(
            await errorMessage(response, "Unable to load user accounts."),
            response.status,
        );
    }
    return adminUserListResponseSchema.parse(await response.json());
};

export const updateAdminUserRole = async (
    userId: number,
    input: UpdateUserRoleRequest,
): Promise<UpdateUserRoleResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updateUserRoleSchema.parse(input)),
    });
    if (!response.ok) {
        throw new AdminUserApiError(
            await errorMessage(response, "Unable to update the account."),
            response.status,
        );
    }
    return updateUserRoleResponseSchema.parse(await response.json());
};
