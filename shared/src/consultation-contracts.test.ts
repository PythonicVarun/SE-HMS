// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import {
    amendmentResponseSchema,
    consultationDetailResponseSchema,
    createAmendmentRequestSchema,
    createPrescriptionRequestSchema,
    patientClinicalHistoryResponseSchema,
    prescriptionItemInputSchema,
    prescriptionResponseSchema,
} from "./index.js";

describe("prescriptionItemInputSchema", () => {
    const validItem = {
        drug_name: "Amoxicillin",
        strength: "500mg",
        dose: "1 capsule",
        frequency: "Three times daily",
        duration_days: 7,
        instructions: "Take after food",
        medicine_id: 12,
    };

    test("validates a complete, correct prescription item", () => {
        const parsed = prescriptionItemInputSchema.parse(validItem);
        expect(parsed.drug_name).toBe("Amoxicillin");
        expect(parsed.strength).toBe("500mg");
        expect(parsed.dose).toBe("1 capsule");
        expect(parsed.frequency).toBe("Three times daily");
        expect(parsed.duration_days).toBe(7);
        expect(parsed.instructions).toBe("Take after food");
        expect(parsed.medicine_id).toBe(12);
    });

    test("accepts optional fields omitted or null", () => {
        const minimal = {
            drug_name: "Paracetamol",
            strength: "650mg",
            dose: "1 tablet",
            frequency: "SOS",
            duration_days: 3,
        };
        const parsed = prescriptionItemInputSchema.parse(minimal);
        expect(parsed.instructions).toBeNull();
        expect(parsed.medicine_id).toBeNull();

        const withNulls = {
            ...minimal,
            instructions: null,
            medicine_id: null,
        };
        const parsedNulls = prescriptionItemInputSchema.parse(withNulls);
        expect(parsedNulls.instructions).toBeNull();
        expect(parsedNulls.medicine_id).toBeNull();
    });

    test("transforms empty or whitespace-only instructions to null", () => {
        const item = {
            drug_name: "Paracetamol",
            strength: "650mg",
            dose: "1 tablet",
            frequency: "SOS",
            duration_days: 3,
            instructions: "   ",
        };
        const parsed = prescriptionItemInputSchema.parse(item);
        expect(parsed.instructions).toBeNull();
    });

    test("rejects empty drug_name, strength, dose, frequency", () => {
        expect(() =>
            prescriptionItemInputSchema.parse({
                ...validItem,
                drug_name: "   ",
            }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({
                ...validItem,
                strength: "",
            }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({
                ...validItem,
                dose: "",
            }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({
                ...validItem,
                frequency: "",
            }),
        ).toThrow();
    });

    test("rejects invalid duration_days (zero, negative, float, over 365)", () => {
        expect(() =>
            prescriptionItemInputSchema.parse({ ...validItem, duration_days: 0 }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({ ...validItem, duration_days: -5 }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({ ...validItem, duration_days: 2.5 }),
        ).toThrow();

        expect(() =>
            prescriptionItemInputSchema.parse({ ...validItem, duration_days: 366 }),
        ).toThrow();
    });
});

describe("createPrescriptionRequestSchema", () => {
    test("accepts one or more items", () => {
        const payload = {
            items: [
                {
                    drug_name: "Metformin",
                    strength: "500mg",
                    dose: "1 tab",
                    frequency: "Twice daily",
                    duration_days: 30,
                },
                {
                    drug_name: "Atorvastatin",
                    strength: "10mg",
                    dose: "1 tab",
                    frequency: "Once daily at night",
                    duration_days: 30,
                },
            ],
        };
        const parsed = createPrescriptionRequestSchema.parse(payload);
        expect(parsed.items).toHaveLength(2);
    });

    test("rejects empty items array", () => {
        expect(() => createPrescriptionRequestSchema.parse({ items: [] })).toThrow();
    });
});

describe("createAmendmentRequestSchema", () => {
    test("accepts non-empty amendment text and trims whitespace", () => {
        const parsed = createAmendmentRequestSchema.parse({
            text: "  Clarified dosage instructions on review.  ",
        });
        expect(parsed.text).toBe("Clarified dosage instructions on review.");
    });

    test("rejects empty or whitespace-only text", () => {
        expect(() => createAmendmentRequestSchema.parse({ text: "" })).toThrow();
        expect(() => createAmendmentRequestSchema.parse({ text: "   \n\t  " })).toThrow();
    });

    test("rejects text exceeding maximum length", () => {
        expect(() =>
            createAmendmentRequestSchema.parse({
                text: "a".repeat(5001),
            }),
        ).toThrow();
    });
});

describe("response schemas validation", () => {
    test("prescriptionResponseSchema validates correct shape", () => {
        const valid = {
            id: 10,
            consultation_id: 20,
            issued_at: "2026-10-07T12:00:00.000Z",
            items: [
                {
                    id: 1,
                    drug_name: "Azithromycin",
                    strength: "500mg",
                    dose: "1 tab",
                    frequency: "Once daily",
                    duration_days: 3,
                    instructions: "Before food",
                    medicine_id: null,
                },
            ],
        };
        const parsed = prescriptionResponseSchema.parse(valid);
        expect(parsed.id).toBe(10);
        expect(parsed.items[0]?.drug_name).toBe("Azithromycin");
    });

    test("amendmentResponseSchema validates correct shape", () => {
        const valid = {
            id: 5,
            consultation_id: 20,
            author_user_id: 2,
            author_name: "Dr. Gregory House",
            text: "Patient advised on potential allergy reaction.",
            created_at: "2026-10-07T14:30:00.000Z",
        };
        const parsed = amendmentResponseSchema.parse(valid);
        expect(parsed.author_name).toBe("Dr. Gregory House");
    });

    test("consultationDetailResponseSchema validates complete consultation detail", () => {
        const valid = {
            id: 1,
            appointment_id: 101,
            chief_complaint: "Persistent cough",
            findings: "Clear chest",
            diagnosis: "Acute bronchitis",
            advice: "Rest and hydration",
            follow_up_date: "2026-10-14",
            completed_at: "2026-10-07T11:00:00.000Z",
            created_at: "2026-10-07T10:30:00.000Z",
            doctor_name: "Dr. Gregory House",
            doctor_registration_no: "DOC-12345",
            patient_id: 42,
            patient_name: "John Doe",
            prescription: null,
            amendments: [],
        };
        const parsed = consultationDetailResponseSchema.parse(valid);
        expect(parsed.id).toBe(1);
        expect(parsed.prescription).toBeNull();
        expect(parsed.amendments).toEqual([]);
    });

    test("patientClinicalHistoryResponseSchema validates history shape", () => {
        const valid = {
            patient: {
                id: 42,
                name: "John Doe",
                allergies: "Penicillin",
                chronic_conditions: "Hypertension",
            },
            consultations: [
                {
                    id: 1,
                    chief_complaint: "Follow-up",
                    findings: "BP 120/80",
                    diagnosis: "Controlled HTN",
                    advice: "Continue medication",
                    follow_up_date: null,
                    completed_at: "2026-09-01T10:00:00.000Z",
                    created_at: "2026-09-01T09:30:00.000Z",
                    doctor_name: "Dr. Gregory House",
                    prescription: {
                        id: 5,
                        issued_at: "2026-09-01T10:00:00.000Z",
                        items: [],
                    },
                    amendments: [
                        {
                            id: 1,
                            author_name: "Dr. Gregory House",
                            text: "Clarified dose",
                            created_at: "2026-09-01T12:00:00.000Z",
                        },
                    ],
                },
            ],
        };
        const parsed = patientClinicalHistoryResponseSchema.parse(valid);
        expect(parsed.patient.allergies).toBe("Penicillin");
        expect(parsed.consultations).toHaveLength(1);
    });
});
