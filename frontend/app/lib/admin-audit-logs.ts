import {
    type AuditLogListResponse,
    apiErrorResponseSchema,
    auditLogListResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class AdminAuditLogApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "AdminAuditLogApiError";
        this.status = status;
    }
}

export const fetchAdminAuditLogs = async (
    query: URLSearchParams,
): Promise<AuditLogListResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/admin/audit-logs?${query.toString()}`);

    if (!response.ok) {
        let message = "Unable to load audit logs";
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) {
                message = parsed.data.error.message;
            }
        } catch {
            message = "Unable to load audit logs";
        }
        throw new AdminAuditLogApiError(message, response.status);
    }

    return auditLogListResponseSchema.parse(await response.json());
};
