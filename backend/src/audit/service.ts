import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

export interface AuditLogInput {
    actorUserId: number;
    action: string;
    entityType: string;
    entityId?: number;
    ipAddress?: string;
    beforeJson?: Prisma.InputJsonValue;
    afterJson?: Prisma.InputJsonValue;
}

export const recordAuditLog = async (
    prisma: PrismaClient | Prisma.TransactionClient,
    input: AuditLogInput,
): Promise<void> => {
    await prisma.audit_logs.create({
        data: {
            actor_user_id: input.actorUserId,
            action: input.action,
            entity_type: input.entityType,
            entity_id: input.entityId,
            ip_address: input.ipAddress,
            before_json: input.beforeJson,
            after_json: input.afterJson,
        },
    });
};
