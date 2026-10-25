import {
    apiErrorResponseSchema,
    type Notification,
    notificationListResponseSchema,
    notificationSchema,
    notificationUnreadCountResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export interface NotificationListResponse {
    notifications: Notification[];
    total: number;
    unread_count: number;
    page: number;
    page_size: number;
}

export class NotificationApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "NotificationApiError";
        this.status = status;
    }
}

const requestNotificationData = async <T>(
    path: string,
    schema: { parse: (value: unknown) => T },
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}/api${path}`);
    const responseText = await response.text();
    let body: unknown;

    try {
        body = JSON.parse(responseText) as unknown;
    } catch {
        throw new NotificationApiError(
            response.ok
                ? "The notification service returned an invalid response. Please try again."
                : `The notification service returned an invalid error response (${response.status}).`,
            response.status,
        );
    }

    if (!response.ok) {
        let message = "Unable to load notifications";
        const parsed = apiErrorResponseSchema.safeParse(body);
        if (parsed.success) {
            message = parsed.data.error.message;
        }
        throw new NotificationApiError(message, response.status);
    }

    return schema.parse(body);
};

export const fetchNotifications = async (
    page: number,
    pageSize: number,
): Promise<NotificationListResponse> => {
    const query = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
    });
    return requestNotificationData(
        `/notifications?${query.toString()}`,
        notificationListResponseSchema,
    );
};

export const fetchUnreadNotificationCount = async (): Promise<number> => {
    const response = await requestNotificationData(
        "/notifications/unread-count",
        notificationUnreadCountResponseSchema,
    );
    return response.unread_count;
};

export const markNotificationAsRead = async (notificationId: number): Promise<Notification> => {
    return requestNotificationData(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        notificationSchema,
    );
};

export const NOTIFICATIONS_CHANGED_EVENT = "hms:notifications-changed";
