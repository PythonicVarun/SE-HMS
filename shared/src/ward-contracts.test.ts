// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import {
    admissionResponseSchema,
    bedStatusSchema,
    createAdmissionRequestSchema,
    createBedRequestSchema,
    createWardRequestSchema,
    dischargeAdmissionRequestSchema,
    updateBedRequestSchema,
    updateWardRequestSchema,
    wardResponseSchema,
} from "./index.js";

// ---------------------------------------------------------------------------
// bedStatusSchema
// ---------------------------------------------------------------------------

describe("bedStatusSchema", () => {
    test("accepts valid bed statuses", () => {
        expect(bedStatusSchema.parse("AVAILABLE")).toBe("AVAILABLE");
        expect(bedStatusSchema.parse("OCCUPIED")).toBe("OCCUPIED");
        expect(bedStatusSchema.parse("MAINTENANCE")).toBe("MAINTENANCE");
    });

    test("rejects invalid bed status", () => {
        expect(() => bedStatusSchema.parse("RESERVED")).toThrow();
        expect(() => bedStatusSchema.parse("")).toThrow();
    });
});

// ---------------------------------------------------------------------------
// createWardRequestSchema
// ---------------------------------------------------------------------------

describe("createWardRequestSchema", () => {
    test("accepts a valid ward creation request", () => {
        const result = createWardRequestSchema.parse({
            name: "General Ward A",
            type: "GENERAL",
            floor: 2,
        });
        expect(result.name).toBe("General Ward A");
        expect(result.type).toBe("GENERAL");
        expect(result.floor).toBe(2);
    });

    test("trims whitespace on name and type", () => {
        const result = createWardRequestSchema.parse({
            name: "  ICU  ",
            type: "  INTENSIVE_CARE  ",
            floor: 0,
        });
        expect(result.name).toBe("ICU");
        expect(result.type).toBe("INTENSIVE_CARE");
    });

    test("rejects empty name", () => {
        expect(() =>
            createWardRequestSchema.parse({ name: "   ", type: "GENERAL", floor: 1 }),
        ).toThrow();
    });

    test("rejects empty type", () => {
        expect(() =>
            createWardRequestSchema.parse({ name: "Ward B", type: "   ", floor: 1 }),
        ).toThrow();
    });

    test("rejects non-integer floor", () => {
        expect(() =>
            createWardRequestSchema.parse({ name: "Ward C", type: "GENERAL", floor: 1.5 }),
        ).toThrow();
    });

    test("accepts negative floor (basement levels)", () => {
        const result = createWardRequestSchema.parse({
            name: "Basement Ward",
            type: "GENERAL",
            floor: -1,
        });
        expect(result.floor).toBe(-1);
    });
});

// ---------------------------------------------------------------------------
// updateWardRequestSchema
// ---------------------------------------------------------------------------

describe("updateWardRequestSchema", () => {
    test("accepts partial update with only name", () => {
        const result = updateWardRequestSchema.parse({ name: "Renamed Ward" });
        expect(result.name).toBe("Renamed Ward");
        expect(result.type).toBeUndefined();
        expect(result.floor).toBeUndefined();
    });

    test("rejects empty object (no fields to update)", () => {
        expect(() => updateWardRequestSchema.parse({})).toThrow();
    });
});

// ---------------------------------------------------------------------------
// createBedRequestSchema
// ---------------------------------------------------------------------------

describe("createBedRequestSchema", () => {
    test("accepts a valid bed creation request with defaults", () => {
        const result = createBedRequestSchema.parse({ number: "B-101" });
        expect(result.number).toBe("B-101");
        expect(result.status).toBeUndefined();
        expect(result.daily_charge_minor).toBeUndefined();
    });

    test("accepts a bed with explicit status and charge", () => {
        const result = createBedRequestSchema.parse({
            number: "B-202",
            status: "MAINTENANCE",
            daily_charge_minor: 150000,
        });
        expect(result.status).toBe("MAINTENANCE");
        expect(result.daily_charge_minor).toBe(150000);
    });

    test("rejects empty bed number", () => {
        expect(() => createBedRequestSchema.parse({ number: "   " })).toThrow();
    });

    test("rejects negative daily charge", () => {
        expect(() =>
            createBedRequestSchema.parse({ number: "B-303", daily_charge_minor: -100 }),
        ).toThrow();
    });

    test("rejects non-integer daily charge", () => {
        expect(() =>
            createBedRequestSchema.parse({ number: "B-303", daily_charge_minor: 100.5 }),
        ).toThrow();
    });

    test("rejects invalid bed status", () => {
        expect(() =>
            createBedRequestSchema.parse({ number: "B-303", status: "RESERVED" }),
        ).toThrow();
    });
});

// ---------------------------------------------------------------------------
// updateBedRequestSchema
// ---------------------------------------------------------------------------

describe("updateBedRequestSchema", () => {
    test("accepts partial update", () => {
        const result = updateBedRequestSchema.parse({ status: "OCCUPIED" });
        expect(result.status).toBe("OCCUPIED");
        expect(result.number).toBeUndefined();
    });

    test("rejects empty object (no fields to update)", () => {
        expect(() => updateBedRequestSchema.parse({})).toThrow();
    });
});

// ---------------------------------------------------------------------------
// wardResponseSchema
// ---------------------------------------------------------------------------

describe("wardResponseSchema", () => {
    test("accepts a ward response with beds", () => {
        const result = wardResponseSchema.parse({
            id: 1,
            name: "General Ward",
            type: "GENERAL",
            floor: 2,
            beds: [
                {
                    id: 10,
                    ward_id: 1,
                    number: "B-101",
                    status: "AVAILABLE",
                    daily_charge_minor: "150000",
                },
            ],
        });
        expect(result.beds).toHaveLength(1);
        expect(result.beds?.[0]?.number).toBe("B-101");
    });

    test("accepts a ward response without beds", () => {
        const result = wardResponseSchema.parse({
            id: 1,
            name: "ICU",
            type: "INTENSIVE_CARE",
            floor: 3,
        });
        expect(result.beds).toBeUndefined();
    });

    test("rejects non-numeric daily_charge_minor in bed response", () => {
        expect(() =>
            wardResponseSchema.parse({
                id: 1,
                name: "Ward",
                type: "GENERAL",
                floor: 1,
                beds: [
                    {
                        id: 10,
                        ward_id: 1,
                        number: "B-101",
                        status: "AVAILABLE",
                        daily_charge_minor: "abc",
                    },
                ],
            }),
        ).toThrow();
    });
});

describe("admission contracts", () => {
    test("accepts an admission request with an optional timestamp", () => {
        expect(
            createAdmissionRequestSchema.parse({
                patient_id: 1,
                bed_id: 2,
                attending_doctor_id: 3,
                admitted_at: "2026-10-22T10:00:00.000Z",
            }).bed_id,
        ).toBe(2);
    });

    test("requires an encounter and non-empty discharge summary", () => {
        expect(() =>
            dischargeAdmissionRequestSchema.parse({ encounter_id: 1, discharge_summary: " " }),
        ).toThrow();
    });

    test("accepts active and discharged admission responses", () => {
        const active = {
            id: 1,
            patient_id: 2,
            bed_id: 3,
            attending_doctor_id: 4,
            admitted_at: "2026-10-22T10:00:00.000Z",
            discharged_at: null,
            discharge_summary: null,
        };
        expect(admissionResponseSchema.parse(active).discharged_at).toBeNull();
        expect(
            admissionResponseSchema.parse({
                ...active,
                discharged_at: "2026-10-23T10:00:00.000Z",
                discharge_summary: "Stable",
            }).discharge_summary,
        ).toBe("Stable");
    });
});
