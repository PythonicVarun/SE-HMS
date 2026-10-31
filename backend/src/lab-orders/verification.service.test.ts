// @ts-expect-error Bun's test module is available when running the test with Bun.
import { expect, mock, test } from "bun:test";
import type { AuthConfig } from "../auth/config.js";
import type { PrismaClient } from "../generated/prisma/client.js";

const notifyVerifiedLabReportEmail = mock(async () => {});
mock.module("../notifications/email.js", () => ({ notifyVerifiedLabReportEmail }));

const { getVerifiedLabOrder, verifyLabResults } = await import("./results.service.js");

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

test("audits reads of a verified lab report", async () => {
    const createAudit = mock(async () => ({}));
    const prisma = {
        lab_orders: {
            findFirst: mock(async () => ({
                id: 5,
                consultation_id: 3,
                patient_id: 7,
                ordered_by_doctor_id: 9,
                status: "VERIFIED",
                ordered_at: new Date("2026-10-01T10:00:00Z"),
                lab_order_items: [
                    {
                        id: 10,
                        lab_test_id: 2,
                        value: "4",
                        unit: "g/dL",
                        reference_range: "3-5",
                        abnormal_flag: false,
                        report_file_url: null,
                        lab_tests: { code: "HB", name: "Hemoglobin" },
                    },
                ],
            })),
        },
        audit_logs: { create: createAudit },
    } as unknown as PrismaClient;

    const result = await getVerifiedLabOrder(prisma, 5, 7);

    expect(result.id).toBe(5);
    expect(createAudit).toHaveBeenCalledWith({
        data: expect.objectContaining({
            actor_user_id: 7,
            action: "MEDICAL_RECORD_READ",
            entity_type: "lab_orders",
            entity_id: 5,
        }),
    });
});
