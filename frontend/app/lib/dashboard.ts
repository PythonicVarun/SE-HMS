import {
    apiErrorResponseSchema,
    type RoleDashboardResponse,
    roleDashboardResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export const fetchRoleDashboard = async (): Promise<RoleDashboardResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/dashboard`);
    if (!response.ok) {
        let message = "Unable to load your dashboard.";
        try {
            const parsed = apiErrorResponseSchema.safeParse(await response.json());
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Keep the fallback when the API response is not JSON.
        }
        throw new Error(message);
    }
    return roleDashboardResponseSchema.parse(await response.json());
};
