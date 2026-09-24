// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { registerRequestSchema } from "./index.js";

const validPayload = {
    name: "  Asha Rao  ",
    email: "  Asha.Rao@Hospital.ORG ",
    password: "Str0ngPass",
    date_of_birth: "1990-05-14",
    gender: "FEMALE",
    blood_group: "O_POSITIVE",
    phone: "+91 98765 43210",
    address: "  221B Residency Road, Bengaluru  ",
    emergency_contact: "  Ravi Rao, +91 90000 00000  ",
    allergies: "  Penicillin  ",
    chronic_conditions: "  Type 2 diabetes  ",
} as const;

describe("registerRequestSchema", () => {
    test("accepts a fully filled valid payload", () => {
        const result = registerRequestSchema.parse(validPayload);
        expect(result.name).toBe("Asha Rao");
        expect(result.email).toBe("asha.rao@hospital.org");
        expect(result.date_of_birth).toBe("1990-05-14");
        expect(result.gender).toBe("FEMALE");
        expect(result.blood_group).toBe("O_POSITIVE");
        expect(result.phone).toBe("+91 98765 43210");
        expect(result.address).toBe("221B Residency Road, Bengaluru");
        expect(result.emergency_contact).toBe("Ravi Rao, +91 90000 00000");
        expect(result.allergies).toBe("Penicillin");
        expect(result.chronic_conditions).toBe("Type 2 diabetes");
    });

    test("accepts a minimal payload with only the required fields", () => {
        const {
            blood_group: _bloodGroup,
            address: _address,
            emergency_contact: _emergencyContact,
            allergies: _allergies,
            chronic_conditions: _chronicConditions,
            ...rest
        } = validPayload;
        const result = registerRequestSchema.parse(rest);
        expect(result.blood_group).toBeUndefined();
        expect(result.address).toBeUndefined();
        expect(result.emergency_contact).toBeUndefined();
        expect(result.allergies).toBeUndefined();
        expect(result.chronic_conditions).toBeUndefined();
    });

    test("treats empty or whitespace-only optional fields as not provided", () => {
        const result = registerRequestSchema.parse({
            ...validPayload,
            address: "   ",
            emergency_contact: "",
        });
        expect(result.address).toBeUndefined();
        expect(result.emergency_contact).toBeUndefined();
    });

    test("rejects a name shorter than two characters", () => {
        expect(() => registerRequestSchema.parse({ ...validPayload, name: "A" })).toThrow();
    });

    test("rejects an invalid email address", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, email: "not-an-email" }),
        ).toThrow();
    });

    test("rejects a password shorter than eight characters", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, password: "Ab1" }),
        ).toThrow();
    });

    test("rejects a password with no letter", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, password: "12345678" }),
        ).toThrow();
    });

    test("rejects a password with no number", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, password: "abcdefgh" }),
        ).toThrow();
    });

    test("rejects a date of birth in the future", () => {
        const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
        expect(() =>
            registerRequestSchema.parse({
                ...validPayload,
                date_of_birth: tomorrow.toISOString().slice(0, 10),
            }),
        ).toThrow();
    });

    test("rejects an implausibly old date of birth", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, date_of_birth: "1850-01-01" }),
        ).toThrow();
    });

    test("rejects a date of birth that is not ISO formatted", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, date_of_birth: "14/05/1990" }),
        ).toThrow();
    });

    test("rejects a gender outside the known set", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, gender: "UNSPECIFIED" }),
        ).toThrow();
    });

    test("rejects a blood group outside the known set", () => {
        expect(() =>
            registerRequestSchema.parse({ ...validPayload, blood_group: "Z_POSITIVE" }),
        ).toThrow();
    });

    test("rejects a phone number that is too short", () => {
        expect(() => registerRequestSchema.parse({ ...validPayload, phone: "12345" })).toThrow();
    });

    test("requires a phone number", () => {
        const { phone: _phone, ...rest } = validPayload;
        expect(() => registerRequestSchema.parse(rest)).toThrow();
    });
});
