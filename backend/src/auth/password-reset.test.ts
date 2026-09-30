// @ts-nocheck Bun provides these test globals at runtime; the backend package typechecks with Node types only.
import { describe, expect, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import type { AuthConfig } from "./config.js";
import { type PasswordResetMailer, requestPasswordReset, resetPassword } from "./service.js";

const config: AuthConfig = {
    jwtSecret: "a-secret-long-enough-for-tests-only",
    jwtIssuer: "hms-test",
    accessTokenTtlSeconds: 900,
    refreshTokenTtlMs: 604800000,
    cookieSecure: false,
    frontendUrl: "http://localhost:5173",
};

describe("password reset flow", () => {
    test("unknown email returns without sending mail or disclosing account existence", async () => {
        let sent = false;
        const mailer: PasswordResetMailer = {
            async send(): Promise<void> {
                sent = true;
            },
        };
        const prisma = {
            async $queryRaw(): Promise<never[]> {
                return [];
            },
        } as unknown as PrismaClient;
        await expect(
            requestPasswordReset(prisma, config, mailer, "missing@example.invalid"),
        ).resolves.toBeUndefined();
        expect(sent).toBe(false);
    });

    test("known email receives a 30-minute reset link and stores only a token digest", async () => {
        let created: Record<string, unknown> | undefined;
        let sentMessage = "";
        const prisma = {
            async $queryRaw(): Promise<Array<{ id: number; name: string; email: string }>> {
                return [{ id: 42, name: "Synthetic User", email: "user@example.invalid" }];
            },
            async $transaction<T>(callback: (tx: unknown) => Promise<T>): Promise<T> {
                return callback({
                    password_reset_tokens: {
                        async updateMany(): Promise<void> {},
                        async create(input: Record<string, unknown>): Promise<void> {
                            created = input;
                        },
                    },
                });
            },
        } as unknown as PrismaClient;
        const mailer: PasswordResetMailer = {
            async send(input): Promise<void> {
                sentMessage = input.text;
            },
        };
        const before = Date.now();
        await requestPasswordReset(prisma, config, mailer, "user@example.invalid");
        const data = created?.data as { token_hash: string; expires_at: Date };
        expect(data.token_hash).toHaveLength(64);
        expect(data.expires_at.getTime()).toBeGreaterThanOrEqual(before + 30 * 60 * 1000 - 1000);
        expect(data.expires_at.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000);
        expect(sentMessage).toContain("/reset-password?token=");
        expect(sentMessage).not.toContain(data.token_hash);
    });

    test("reset spends the token and updates the password and active sessions", async () => {
        const writes: string[] = [];
        const prisma = {
            async $transaction<T>(callback: (tx: unknown) => Promise<T>): Promise<T> {
                return callback({
                    async $queryRaw(): Promise<Array<{ id: number; user_id: number }>> {
                        return [{ id: 7, user_id: 42 }];
                    },
                    users: {
                        async update(): Promise<void> {
                            writes.push("password");
                        },
                    },
                    password_reset_tokens: {
                        async update(): Promise<void> {
                            writes.push("used");
                        },
                    },
                    refresh_tokens: {
                        async updateMany(): Promise<void> {
                            writes.push("sessions");
                        },
                    },
                });
            },
        } as unknown as PrismaClient;
        await resetPassword(prisma, { token: "a-valid-token", password: "new-password-123" });
        expect(writes).toEqual(["password", "used", "sessions"]);
    });
});
