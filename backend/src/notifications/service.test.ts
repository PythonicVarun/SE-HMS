// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { listNotifications, markNotificationRead } from "./service.js";

const record = {
    id: 8,
    type: "APPOINTMENT_CANCELLED",
    title: "Appointment cancelled",
    body: "Please book another time.",
    read_at: null,
    created_at: new Date("2026-10-22T10:00:00Z"),
};

describe("notification service", () => {
    test("lists only the owner's notifications with stable pagination and unread count", async () => {
        const findMany = mock(async () => [record]);
        const count = mock(async () => 1);
        const prisma = {
            notifications: { findMany, count },
        } as unknown as PrismaClient;

        const result = await listNotifications(prisma, 42, { page: 2, pageSize: 10 });

        expect(findMany).toHaveBeenCalledWith({
            where: { user_id: 42 },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
            skip: 10,
            take: 10,
        });
        expect(count).toHaveBeenCalledWith({ where: { user_id: 42 } });
        expect(count).toHaveBeenCalledWith({ where: { user_id: 42, read_at: null } });
        expect(result.notifications[0]?.created_at).toBe("2026-10-22T10:00:00.000Z");
        expect(result.unread_count).toBe(1);
    });

    test("marks a notification read only when owned by the signed-in user", async () => {
        const updateMany = mock(async () => ({ count: 1 }));
        const findFirst = mock(async () => ({ ...record, read_at: new Date() }));
        const prisma = {
            notifications: { updateMany, findFirst },
        } as unknown as PrismaClient;

        await markNotificationRead(prisma, 42, 8);

        expect(updateMany).toHaveBeenCalledWith({
            where: { id: 8, user_id: 42, read_at: null },
            data: { read_at: expect.any(Date) },
        });
        expect(findFirst).toHaveBeenCalledWith({ where: { id: 8, user_id: 42 } });
    });

    test("does not reveal another user's notification", async () => {
        const prisma = {
            notifications: {
                updateMany: mock(async () => ({ count: 0 })),
                findFirst: mock(async () => null),
            },
        } as unknown as PrismaClient;

        await expect(markNotificationRead(prisma, 42, 8)).rejects.toMatchObject({
            status: 404,
            code: "NOTIFICATION_NOT_FOUND",
        });
    });
});
