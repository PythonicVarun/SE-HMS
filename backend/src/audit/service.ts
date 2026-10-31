import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

export interface AuditEntry {
    actorUserId: number;
    action: "CREATE" | "UPDATE" | "DELETE" | "MEDICAL_RECORD_READ";
    entityType: string;
    entityId: number;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
    ipAddress?: string;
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
            before_json: entry.before,
            after_json: entry.after,
            ip_address: entry.ipAddress,
        },
    });
};

export const recordAuditLog = async (
    prisma: Pick<PrismaClient, "audit_logs">,
    entry: AuditEntry,
): Promise<void> => recordAudit(prisma, entry);
