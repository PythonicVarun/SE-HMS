import "@dotenvx/dotenvx/config";
// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { type Prisma, PrismaClient } from "../generated/prisma/client.js";

const DATABASE_URL = process.env.DATABASE_URL;
const describeIf = (condition: boolean) => (condition ? describe : describe.skip);

describeIf(typeof DATABASE_URL === "string" && DATABASE_URL.length > 0)(
    "audit log append-only PostgreSQL protection",
    () => {
        let prisma: PrismaClient;

        beforeAll(() => {
            if (DATABASE_URL === undefined || DATABASE_URL.length === 0) {
                throw new Error("DATABASE_URL is required for audit integration tests");
            }
            prisma = new PrismaClient({ adapter: new PrismaPg(DATABASE_URL) });
        });

        afterAll(async () => {
            await prisma?.$disconnect();
        });

        const attemptMutation = async (
            mutation: (tx: Prisma.TransactionClient, auditId: number) => Promise<unknown>,
        ): Promise<void> => {
            let mutationError: unknown;
            try {
                await prisma.$transaction(async (tx) => {
                    const user = await tx.users.create({
                        data: {
                            name: "Synthetic Audit Test Actor",
                            email: `audit-test-${randomUUID()}@example.test`,
                            password_hash: "not-a-real-hash",
                            role: "ADMIN",
                        },
                    });
                    const audit = await tx.audit_logs.create({
                        data: {
                            actor_user_id: user.id,
                            action: "TEST",
                            entity_type: "test",
                        },
                    });
                    await mutation(tx, audit.id);
                    throw new Error("AUDIT_MUTATION_ALLOWED");
                });
            } catch (error: unknown) {
                mutationError = error;
            }

            expect(mutationError).toBeDefined();
            expect(String(mutationError)).toContain("audit_logs is append-only");
        };

        test("rejects audit row updates", async () => {
            await attemptMutation((tx, auditId) =>
                tx.audit_logs.update({ where: { id: auditId }, data: { action: "TAMPERED" } }),
            );
        });

        test("rejects audit row deletes", async () => {
            await attemptMutation((tx, auditId) =>
                tx.audit_logs.delete({ where: { id: auditId } }),
            );
        });
    },
);
