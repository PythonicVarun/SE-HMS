import type { NotificationListQuery } from "@hms/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

const notificationRecord = (record: {
    id: number;
    type: string;
    title: string;
    body: string;
    read_at: Date | null;
    created_at: Date;
}) => ({
    id: record.id,
    type: record.type,
    title: record.title,
    body: record.body,
    read_at: record.read_at?.toISOString() ?? null,
    created_at: record.created_at.toISOString(),
});

export const listNotifications = async (
    prisma: PrismaClient,
    userId: number,
    query: NotificationListQuery,
) => {
    const where = { user_id: userId };
    const [records, total, unreadCount] = await Promise.all([
        prisma.notifications.findMany({
            where,
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            skip: (query.page - 1) * query.pageSize,
            take: query.pageSize,
        }),
        prisma.notifications.count({ where }),
        prisma.notifications.count({ where: { ...where, read_at: null } }),
    ]);

    return {
        notifications: records.map(notificationRecord),
        total,
        unread_count: unreadCount,
        page: query.page,
        page_size: query.pageSize,
    };
};

export const countUnreadNotifications = async (prisma: PrismaClient, userId: number) => ({
    unread_count: await prisma.notifications.count({ where: { user_id: userId, read_at: null } }),
});

export const markNotificationRead = async (
    prisma: PrismaClient,
    userId: number,
    notificationId: number,
) => {
    await prisma.notifications.updateMany({
        where: { id: notificationId, user_id: userId, read_at: null },
        data: { read_at: new Date() },
    });
    const record = await prisma.notifications.findFirst({
        where: { id: notificationId, user_id: userId },
    });

    if (record === null) {
        throw new HttpError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
    }

    return notificationRecord(record);
};
