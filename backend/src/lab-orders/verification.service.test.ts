// @ts-expect-error Bun's test module is available when running the test with Bun.
import { expect, mock, test } from "bun:test";
import type { AuthConfig } from "../auth/config.js";
import type { PrismaClient } from "../generated/prisma/client.js";

const notifyVerifiedLabReportEmail = mock(async () => {});
mock.module("../notifications/email.js", () => ({ notifyVerifiedLabReportEmail }));

const { verifyLabResults } = await import("./results.service.js");

const config = {} as AuthConfig;

test("emails each report only after the verification transaction commits", async () => {
    let committed = false;
    notifyVerifiedLabReportEmail.mockImplementation(async () => {
        expect(committed).toBe(true);
    });
    const tx = {
        lab_orders: { updateMany: mock(async () => ({ count: 1 })) },
        lab_order_items: { updateMany: mock(async () => ({ count: 2 })) },
        notifications: { create: mock(async () => ({})) },
        audit_logs: { create: mock(async () => ({})) },
    };
    const prisma = {
        lab_order_items: {
            findUnique: mock(async ({ where }: { where: { id: number } }) => ({
                verified_at: new Date(),
                lab_orders: { patients: { users: { email: `patient-${where.id}@example.test` } } },
            })),
        },
        lab_orders: {
            findUnique: mock(async () => ({
                status: "RESULT_ENTERED",
                patients: { user_id: 1 },
                lab_order_items: [
                    { id: 10, value: "4", unit: "g/dL" },
                    { id: 11, value: "8", unit: "mg/dL" },
                ],
            })),
        },
        $transaction: mock(async (callback: (client: typeof tx) => Promise<void>) => {
            await callback(tx);
            committed = true;
        }),
    } as unknown as PrismaClient;

    await verifyLabResults(prisma, config, 5, 9);

    expect(notifyVerifiedLabReportEmail).toHaveBeenCalledTimes(2);
    expect(notifyVerifiedLabReportEmail).toHaveBeenNthCalledWith(1, prisma, config, 10);
    expect(notifyVerifiedLabReportEmail).toHaveBeenNthCalledWith(2, prisma, config, 11);
});
