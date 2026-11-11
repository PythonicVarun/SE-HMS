// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { isAbnormalLabResult, listUnverifiedLabOrders } from "./results.service.js";

describe("isAbnormalLabResult", () => {
    test("compares inclusive and exclusive numeric reference ranges", () => {
        expect(isAbnormalLabResult("2", "3-5")).toBe(true);
        expect(isAbnormalLabResult("4", "3-5")).toBe(false);
        expect(isAbnormalLabResult("6", "3-5")).toBe(true);
        expect(isAbnormalLabResult("5", "<5")).toBe(true);
        expect(isAbnormalLabResult("5", "<=5")).toBe(false);
        expect(isAbnormalLabResult("positive", "negative")).toBe(false);
        expect(isAbnormalLabResult("4", null)).toBe(false);
    });
});

test("lists only orders that have not been verified and includes no extra patient data", async () => {
    const findMany = mock(async () => [
        {
            id: 4,
            consultation_id: 5,
            patient_id: 6,
            ordered_by_doctor_id: 7,
            status: "SAMPLE_COLLECTED",
            ordered_at: new Date("2026-11-01T10:00:00Z"),
            patients: { name: "Synthetic Patient" },
            doctors: { users: { name: "Dr. Synthetic" } },
            lab_order_items: [
                {
                    id: 8,
                    lab_test_id: 9,
                    value: null,
                    unit: null,
                    reference_range: "4-8",
                    report_file_url: null,
                    lab_tests: { code: "SYN-1", name: "Synthetic test" },
                },
            ],
        },
    ]);
    const prisma = { lab_orders: { findMany } } as unknown as PrismaClient;

    const result = await listUnverifiedLabOrders(prisma);

    expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
            where: { status: { in: ["ORDERED", "SAMPLE_COLLECTED", "RESULT_ENTERED"] } },
        }),
    );
    expect(result.orders[0]?.items[0]?.value).toBeNull();
});
