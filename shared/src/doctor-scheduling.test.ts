// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { doctorAvailabilityRequestSchema, doctorLeaveRequestSchema } from "./index.js";

describe("doctor scheduling contracts", () => {
    test("accepts valid weekly availability and an open-ended effective range", () => {
        expect(
            doctorAvailabilityRequestSchema.parse({
                day_of_week: 1,
                start_time: "09:00",
                end_time: "12:00",
                slot_duration_min: 20,
                valid_from: "2026-10-08",
            }).valid_to,
        ).toBeUndefined();
    });

    test("rejects invalid times and reversed effective dates", () => {
        expect(
            doctorAvailabilityRequestSchema.safeParse({
                day_of_week: 1,
                start_time: "12:00",
                end_time: "09:00",
                slot_duration_min: 20,
                valid_from: "2026-10-08",
                valid_to: "2026-10-07",
            }).success,
        ).toBe(false);
    });

    test("rejects a leave range that ends before it starts", () => {
        expect(
            doctorLeaveRequestSchema.safeParse({
                start_date: "2026-10-09",
                end_date: "2026-10-08",
            }).success,
        ).toBe(false);
    });
});
