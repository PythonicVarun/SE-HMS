// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { generateMrn } from "./mrn.js";

describe("generateMrn", () => {
    test("generates an MRN for a single digit patient ID", () => {
        expect(generateMrn(1, 2026)).toBe("MRN-2026-000001");
    });

    test("pads the patient ID to six digits", () => {
        expect(generateMrn(42, 2026)).toBe("MRN-2026-000042");
    });

    test("generates the correct MRN for larger IDs", () => {
        expect(generateMrn(347, 2026)).toBe("MRN-2026-000347");
    });

    test("does not truncate IDs larger than six digits", () => {
        expect(generateMrn(1234567, 2026)).toBe("MRN-2026-1234567");
    });

    test("rejects zero", () => {
        expect(() => generateMrn(0, 2026)).toThrow();
    });

    test("rejects negative IDs", () => {
        expect(() => generateMrn(-1, 2026)).toThrow();
    });

    test("rejects non-integer IDs", () => {
        expect(() => generateMrn(1.5, 2026)).toThrow();
    });
});
