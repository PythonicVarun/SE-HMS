import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

export interface AuditEntry {
    actorUserId: number;
    action: string;
    entityType: string;
    entityId?: number;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
    ipAddress?: string;
    beforeJson?: Prisma.InputJsonValue;
    afterJson?: Prisma.InputJsonValue;
}

export const recordAudit = async (
    tx: Pick<Prisma.TransactionClient, "audit_logs">,
    entry: AuditEntry,
): Promise<void> => {
    await tx.audit_logs.create({
        data: {
            actor_user_id: entry.actorUserId,
            action: entry.action,
            entity_type: entry.entityType,
            entity_id: entry.entityId,
            before_json: entry.beforeJson ?? entry.before,
            after_json: entry.afterJson ?? entry.after,
            ip_address: entry.ipAddress,
        },
    });
};

export const recordAuditLog = async (
    prisma: PrismaClient | Prisma.TransactionClient,
    entry: AuditEntry,
): Promise<void> => recordAudit(prisma, entry);
