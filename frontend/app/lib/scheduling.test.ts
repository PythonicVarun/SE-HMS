// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { upcomingSlots } from "./scheduling";

const addDays = (date: Date, days: number): string => {
    const result = new Date(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
};

describe("upcomingSlots", () => {
    test("uses active backend windows, excludes leave, and keeps slots inside the window", () => {
        const today = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).format(new Date());
        const [year, month, day] = today.split("-").map(Number);
        const todayUtc = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
        const tomorrow = addDays(todayUtc, 1);

        const slots = upcomingSlots(
            Array.from({ length: 7 }, (_, index) => ({
                id: index + 1,
                day_of_week: index + 1,
                start_time: "09:00",
                end_time: "10:10",
                slot_duration_min: 30,
                valid_from: tomorrow,
                valid_to: addDays(todayUtc, 8),
            })),
            [{ id: 1, start_date: tomorrow, end_date: tomorrow, reason: null }],
            6,
            14,
        );

        expect(slots).toHaveLength(6);
        expect(slots[0]?.isoDate).not.toBe(tomorrow);
        expect(slots.every((slot) => slot.slots.join(",") === "09:00,09:30")).toBe(true);
    });
});
