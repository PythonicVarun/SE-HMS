// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { isAbnormalLabResult } from "./results.service.js";

describe("isAbnormalLabResult", () => {
    test("compares a result to inclusive and exclusive numeric ranges", () => {
        expect(isAbnormalLabResult("2", "3-5")).toBe(true);
        expect(isAbnormalLabResult("4", "3-5")).toBe(false);
        expect(isAbnormalLabResult("6", "3-5")).toBe(true);
        expect(isAbnormalLabResult("5", "<5")).toBe(true);
        expect(isAbnormalLabResult("5", "<=5")).toBe(false);
        expect(isAbnormalLabResult("positive", "negative")).toBe(false);
        expect(isAbnormalLabResult("4", null)).toBe(false);
    });
});
