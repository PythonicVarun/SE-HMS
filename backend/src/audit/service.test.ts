// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { recordAuditLog } from "./service.js";

describe("recordAuditLog", () => {
    test("creates an audit entry without before or after details", async () => {
        const create = mock(async () => ({}));
        const prisma = { audit_logs: { create } } as unknown as PrismaClient;

        await recordAuditLog(prisma, {
            actorUserId: 7,
            action: "MEDICAL_RECORD_READ",
            entityType: "patients",
            entityId: 42,
            ipAddress: "127.0.0.1",
        });

        expect(create).toHaveBeenCalledWith({
            data: {
                actor_user_id: 7,
                action: "MEDICAL_RECORD_READ",
                entity_type: "patients",
                entity_id: 42,
                ip_address: "127.0.0.1",
            },
        });
    });
});
