// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import type { AddressInfo } from "node:net";
import { createApp } from "../app.js";
import { signAccessToken } from "../auth/tokens.js";
import type { PrismaClient } from "../generated/prisma/client.js";

const config = {
    jwtSecret: "a-very-long-test-secret-at-least-32-chars-long",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    mail: undefined,
};

describe("GET /admin/audit-logs", () => {
    let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
    let baseUrl: string;
    const findMany = mock(async () => [
        {
            id: 7,
            created_at: new Date("2026-10-12T10:30:00.000Z"),
            action: "ACCOUNT_UPDATED",
            entity_type: "user",
            entity_id: 42,
            before_json: { password_hash: "protected" },
            after_json: { password_hash: "protected" },
            users: { id: 9, name: "Admin User", role: "ADMIN" as const },
        },
    ]);
    const count = mock(async () => 1);
    const findUser = mock(async ({ where }: { where: { id: number } }) => ({
        role: where.id === 8 ? ("RECEPTIONIST" as const) : ("ADMIN" as const),
        status: "ACTIVE" as const,
    }));

    beforeAll(() => {
        const app = createApp({
            prisma: {
                users: { findUnique: findUser },
                audit_logs: { findMany, count },
                login_attempts: { create: async () => ({}) },
            } as unknown as PrismaClient,
            authConfig: config,
        });
        server = app.listen(0);
        baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
    });

    afterAll(() => server?.close());

    const request = async (token: string | null, query = ""): Promise<Response> =>
        fetch(`${baseUrl}/admin/audit-logs${query}`, {
            headers: token === null ? {} : { Authorization: `Bearer ${token}` },
        });

    test("rejects unauthenticated requests with 401", async () => {
        const response = await request(null);
        expect(response.status).toBe(401);
    });

    test("rejects authenticated non-admin users with 403", async () => {
        const token = signAccessToken({ userId: 8, role: "RECEPTIONIST" }, config);
        const response = await request(token);
        expect(response.status).toBe(403);
    });

    test("applies actor, entity, and inclusive date filters together", async () => {
        findMany.mockClear();
        count.mockClear();
        const token = signAccessToken({ userId: 9, role: "ADMIN" }, config);
        const response = await request(
            token,
            "?actor=Admin&entity_type=user&start_date=2026-10-12&end_date=2026-10-12",
        );

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({
            audit_logs: [
                {
                    id: 7,
                    created_at: "2026-10-12T10:30:00.000Z",
                    action: "ACCOUNT_UPDATED",
                    entity_type: "user",
                    entity_id: 42,
                    actor: { id: 9, name: "Admin User", role: "ADMIN" },
                },
            ],
            page: 1,
            pageSize: 20,
            total: 1,
        });

        const [findManyArgs] = findMany.mock.calls[0] as [
            {
                where: {
                    users: { is: { OR: unknown[] } };
                    entity_type: string;
                    created_at: { gte: Date; lt: Date };
                };
                select: Record<string, unknown>;
            },
        ];
        expect(findManyArgs.where.entity_type).toBe("user");
        expect(findManyArgs.where.created_at.gte.toISOString()).toBe("2026-10-12T00:00:00.000Z");
        expect(findManyArgs.where.created_at.lt.toISOString()).toBe("2026-10-13T00:00:00.000Z");
        expect(findManyArgs.select).not.toHaveProperty("before_json");
        expect(findManyArgs.select).not.toHaveProperty("after_json");
    });

    test("rejects an end date before the start date", async () => {
        const token = signAccessToken({ userId: 9, role: "ADMIN" }, config);
        const response = await request(token, "?start_date=2026-10-13&end_date=2026-10-12");
        expect(response.status).toBe(400);
    });
});
