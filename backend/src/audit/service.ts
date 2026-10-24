import type { PrismaClient } from "../generated/prisma/client.js";

export interface AuditLogInput {
    actorUserId: number;
    action: string;
    entityType: string;
    entityId?: number;
    ipAddress?: string;
}

export const recordAuditLog = async (prisma: PrismaClient, input: AuditLogInput): Promise<void> => {
    await prisma.audit_logs.create({
        data: {
            actor_user_id: input.actorUserId,
            action: input.action,
            entity_type: input.entityType,
            entity_id: input.entityId,
            ip_address: input.ipAddress,
        },
    });
};
