// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    completeConsultation,
    createAmendment,
    createPrescription,
    getConsultationDetail,
    getDoctorConsultationWorklist,
    getPatientClinicalHistory,
    openConsultation,
    updateConsultation,
} from "./service.js";

// Helper to construct a mock doctor lookup
const createDoctorMock = (doctorId = 1, doctorName = "Dr. Jane Smith") => ({
    id: doctorId,
    user_id: 10,
    specialisation_id: 1,
    qualification: "MBBS, MD",
    registration_no: "DOC-12345",
    years_experience: 10,
    consultation_fee_minor: 50000n,
    bio: null,
    status: "ACTIVE",
    created_at: new Date(),
    updated_at: new Date(),
    users: { name: doctorName },
});

// Helper for an active consultation
const createActiveConsultationMock = (doctorId = 1, consultationId = 100) => ({
    id: consultationId,
    appointment_id: 200,
    chief_complaint: "Persistent sore throat",
    findings: "Erythematous pharynx",
    diagnosis: "Pharyngitis",
    advice: "Warm water gargles",
    follow_up_date: new Date("2026-10-15"),
    completed_at: null,
    deleted_at: null,
    created_at: new Date("2026-10-07T09:00:00Z"),
    updated_at: new Date("2026-10-07T09:00:00Z"),
    prescriptions: null,
    appointments: {
        doctor_id: doctorId,
        patient_id: 42,
        doctors: { users: { name: "Dr. Jane Smith" } },
        patients: { name: "Asha Rao" },
    },
});

// Helper for a completed consultation
const createCompletedConsultationMock = (doctorId = 1, consultationId = 100) => ({
    ...createActiveConsultationMock(doctorId, consultationId),
    completed_at: new Date("2026-10-07T10:00:00Z"),
});

describe("FR-CON-3 — Prescriptions & Medication Orders", () => {
    const validPrescriptionInput = {
        items: [
            {
                drug_name: "Amoxicillin",
                strength: "500mg",
                dose: "1 capsule",
                frequency: "Three times daily",
                duration_days: 7,
                instructions: "Take after food",
                medicine_id: 101,
            },
            {
                drug_name: "Paracetamol",
                strength: "650mg",
                dose: "1 tablet",
                frequency: "As needed for pain",
                duration_days: 3,
                instructions: null,
                medicine_id: null,
            },
        ],
    };

    test("1 & 2 & 3. Authorized doctor can attach a prescription with multiple items storing all clinical attributes", async () => {
        let prescriptionCreatedData: unknown;
        let itemsCreatedData: unknown;

        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1, "Dr. Jane Smith")),
            },
            consultations: {
                findUnique: mock(async () => createActiveConsultationMock(1, 100)),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) => {
                const tx = {
                    prescriptions: {
                        create: mock(async (args: { data: unknown }) => {
                            prescriptionCreatedData = args.data;
                            return { id: 50 };
                        }),
                        findUniqueOrThrow: mock(async () => ({
                            id: 50,
                            consultation_id: 100,
                            issued_at: new Date("2026-10-07T09:30:00Z"),
                            prescription_items: [
                                {
                                    id: 1,
                                    drug_name: "Amoxicillin",
                                    strength: "500mg",
                                    dose: "1 capsule",
                                    frequency: "Three times daily",
                                    duration_days: 7,
                                    instructions: "Take after food",
                                    medicine_id: 101,
                                },
                                {
                                    id: 2,
                                    drug_name: "Paracetamol",
                                    strength: "650mg",
                                    dose: "1 tablet",
                                    frequency: "As needed for pain",
                                    duration_days: 3,
                                    instructions: null,
                                    medicine_id: null,
                                },
                            ],
                        })),
                    },
                    prescription_items: {
                        createMany: mock(async (args: { data: unknown }) => {
                            itemsCreatedData = args.data;
                            return { count: 2 };
                        }),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                };
                return callback(tx);
            }),
        } as unknown as PrismaClient;

        const result = await createPrescription(
            prismaMock,
            10, // doctor user ID
            100, // consultation ID
            validPrescriptionInput,
        );

        expect(result.id).toBe(50);
        expect(result.consultation_id).toBe(100);
        expect(result.items).toHaveLength(2);

        // Verify each item stores all required clinical fields
        expect(result.items[0]).toEqual({
            id: 1,
            drug_name: "Amoxicillin",
            strength: "500mg",
            dose: "1 capsule",
            frequency: "Three times daily",
            duration_days: 7,
            instructions: "Take after food",
            medicine_id: 101,
        });

        expect(result.items[1]).toEqual({
            id: 2,
            drug_name: "Paracetamol",
            strength: "650mg",
            dose: "1 tablet",
            frequency: "As needed for pain",
            duration_days: 3,
            instructions: null,
            medicine_id: null,
        });

        expect(prescriptionCreatedData).toMatchObject({
            consultation_id: 100,
        });
        expect(Array.isArray(itemsCreatedData)).toBe(true);
        expect(itemsCreatedData as unknown[]).toHaveLength(2);
    });

    test("5. Unauthorized doctor cannot prescribe for another doctor's consultation", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(2, "Dr. Other Doctor")),
            },
            consultations: {
                // Consultation belongs to doctor_id: 1
                findUnique: mock(async () => createActiveConsultationMock(1, 100)),
            },
        } as unknown as PrismaClient;

        try {
            await createPrescription(prismaMock, 20, 100, validPrescriptionInput);
            expect().fail("Should have thrown 403 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(403);
            expect(httpErr.code).toBe("FORBIDDEN");
            expect(httpErr.message).toBe("You are not the doctor for this consultation");
        }
    });

    test("6. Prescription creation uses transaction pattern and throws 404 if consultation does not exist", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        await expect(
            createPrescription(prismaMock, 10, 999, validPrescriptionInput),
        ).rejects.toThrow("Consultation was not found");
    });

    test("Cannot attach prescription to a completed consultation", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => createCompletedConsultationMock(1, 100)),
            },
        } as unknown as PrismaClient;

        try {
            await createPrescription(prismaMock, 10, 100, validPrescriptionInput);
            expect().fail("Should have thrown 409 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("CONSULTATION_COMPLETED");
            expect(httpErr.message).toBe("Cannot prescribe on a completed consultation");
        }
    });

    test("Cannot create duplicate prescription when one already exists", async () => {
        const consultationWithRx = {
            ...createActiveConsultationMock(1, 100),
            prescriptions: { id: 88 },
        };

        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => consultationWithRx),
            },
        } as unknown as PrismaClient;

        try {
            await createPrescription(prismaMock, 10, 100, validPrescriptionInput);
            expect().fail("Should have thrown 409 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("PRESCRIPTION_EXISTS");
            expect(httpErr.message).toBe("This consultation already has a prescription");
        }
    });

    test("Converts a concurrent prescription unique violation to a conflict", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => createActiveConsultationMock(1, 100)),
            },
            $transaction: mock(async () => {
                throw new Prisma.PrismaClientKnownRequestError(
                    "Unique constraint failed on the fields: (`consultation_id`)",
                    { code: "P2002", clientVersion: "7.10.0" },
                );
            }),
        } as unknown as PrismaClient;

        await expect(
            createPrescription(prismaMock, 10, 100, validPrescriptionInput),
        ).rejects.toMatchObject({
            status: 409,
            code: "PRESCRIPTION_EXISTS",
        });
    });

    test("Rejects with 403 when user is not linked to a doctor profile", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        try {
            await createPrescription(prismaMock, 99, 100, validPrescriptionInput);
            expect().fail("Should have thrown 403 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(403);
            expect(httpErr.code).toBe("FORBIDDEN");
            expect(httpErr.message).toBe("Your account is not linked to a doctor profile");
        }
    });
});

describe("FR-CON-4 — Previous Consultation, Prescription & Allergy History", () => {
    test("7, 8, 9, 10, 11. Doctor can retrieve patient history with previous consultations, prescriptions, and allergies", async () => {
        let queriedConsultationsWhere: unknown;
        const audited: Array<{ entity_type: string; entity_id: number | null }> = [];
        const createAudit = mock(
            async (args: { data: { entity_type: string; entity_id: number | null } }) => {
                audited.push(args.data);
                return {};
            },
        );

        const prismaMock = {
            audit_logs: { create: createAudit },
            doctors: {
                findUnique: mock(async () => createDoctorMock(1, "Dr. Jane Smith")),
            },
            consultations: {
                // Current consultation
                findUnique: mock(async () => ({
                    id: 100,
                    appointments: { doctor_id: 1, patient_id: 42 },
                })),
                findMany: mock(async (args: { where: unknown }) => {
                    queriedConsultationsWhere = args.where;
                    return [
                        {
                            id: 85,
                            chief_complaint: "High fever and chills",
                            findings: "Temperature 102F",
                            diagnosis: "Viral fever",
                            advice: "Bed rest, plenty of fluids",
                            follow_up_date: new Date("2026-08-20"),
                            completed_at: new Date("2026-08-15T10:30:00Z"),
                            created_at: new Date("2026-08-15T10:00:00Z"),
                            appointments: {
                                doctors: { users: { name: "Dr. Gregory House" } },
                            },
                            prescriptions: {
                                id: 40,
                                issued_at: new Date("2026-08-15T10:25:00Z"),
                                deleted_at: null,
                                prescription_items: [
                                    {
                                        id: 10,
                                        drug_name: "Paracetamol",
                                        strength: "650mg",
                                        dose: "1 tab",
                                        frequency: "TDS",
                                        duration_days: 5,
                                        instructions: "After meals",
                                        medicine_id: null,
                                    },
                                ],
                            },
                            consultation_amendments: [
                                {
                                    id: 1,
                                    text: "Updated fluid intake guidance.",
                                    created_at: new Date("2026-08-15T12:00:00Z"),
                                    users: { name: "Dr. Gregory House" },
                                },
                            ],
                        },
                    ];
                }),
            },
            patients: {
                findUnique: mock(async () => ({
                    id: 42,
                    name: "Asha Rao",
                    allergies: "Severe penicillin allergy, Aspirin",
                    chronic_conditions: "Hypertension",
                })),
            },
        } as unknown as PrismaClient;

        const history = await getPatientClinicalHistory(prismaMock, 10, 100);

        // 10. History contains recorded allergies and chronic conditions
        expect(history.patient.id).toBe(42);
        expect(history.patient.name).toBe("Asha Rao");
        expect(history.patient.allergies).toBe("Severe penicillin allergy, Aspirin");
        expect(history.patient.chronic_conditions).toBe("Hypertension");
        expect(audited).toEqual([
            expect.objectContaining({ entity_type: "patients", entity_id: 42 }),
            expect.objectContaining({ entity_type: "consultations", entity_id: 85 }),
            expect.objectContaining({ entity_type: "prescriptions", entity_id: 40 }),
        ]);

        // 8. History contains previous consultations
        expect(history.consultations).toHaveLength(1);
        const pastConsult = history.consultations[0];
        expect(pastConsult?.id).toBe(85);
        expect(pastConsult?.chief_complaint).toBe("High fever and chills");
        expect(pastConsult?.diagnosis).toBe("Viral fever");
        expect(pastConsult?.doctor_name).toBe("Dr. Gregory House");

        // 9. History contains previous prescriptions
        expect(pastConsult?.prescription).not.toBeNull();
        expect(pastConsult?.prescription?.items).toHaveLength(1);
        expect(pastConsult?.prescription?.items[0]?.drug_name).toBe("Paracetamol");

        // History contains past amendments
        expect(pastConsult?.amendments).toHaveLength(1);
        expect(pastConsult?.amendments[0]?.text).toBe("Updated fluid intake guidance.");

        // 11. History belongs to the correct patient and excludes current consultation
        expect(queriedConsultationsWhere).toEqual({
            id: { not: 100 },
            deleted_at: null,
            appointments: { patient_id: 42 },
        });
    });

    test("12. Unauthorized access is rejected when doctor is not assigned to current consultation", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(2, "Dr. Unassigned")),
            },
            consultations: {
                findUnique: mock(async () => ({
                    id: 100,
                    appointments: { doctor_id: 1, patient_id: 42 },
                })),
            },
        } as unknown as PrismaClient;

        try {
            await getPatientClinicalHistory(prismaMock, 20, 100);
            expect().fail("Should have thrown 403 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(403);
            expect(httpErr.code).toBe("FORBIDDEN");
            expect(httpErr.message).toBe("You are not the doctor for this consultation");
        }
    });

    test("Throws 404 when consultation does not exist", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => null),
            },
        } as unknown as PrismaClient;

        await expect(getPatientClinicalHistory(prismaMock, 10, 999)).rejects.toThrow(
            "Consultation was not found",
        );
    });

    test("Throws 404 when patient record does not exist", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                findUnique: mock(async () => ({
                    id: 100,
                    appointments: { doctor_id: 1, patient_id: 42 },
                })),
            },
            patients: {
                findUnique: mock(async () => null),
            },
            consultations_findMany: mock(async () => []),
        };
        (prismaMock.consultations as Record<string, unknown>).findMany = mock(async () => []);

        await expect(
            getPatientClinicalHistory(prismaMock as unknown as PrismaClient, 10, 100),
        ).rejects.toThrow("Patient record was not found");
    });
});

describe("FR-CON-6 — Immutable Completed Consultations & Append-Only Amendments", () => {
    test("13 & 17. Completed consultation cannot have its original clinical text overwritten (no consultation update)", async () => {
        const updateConsultationMock = mock(async () => {
            throw new Error("MUTATION_FORBIDDEN: consultations table must be immutable");
        });

        const amendmentCreatedRows: unknown[] = [];

        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1, "Dr. Jane Smith")),
            },
            consultations: {
                findUnique: mock(async () => createCompletedConsultationMock(1, 100)),
                update: updateConsultationMock,
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    consultation_amendments: {
                        create: mock(async (args: { data: unknown }) => {
                            amendmentCreatedRows.push(args.data);
                            return {
                                id: 1,
                                consultation_id: 100,
                                author_user_id: 10,
                                text: "Addendum: patient reported mild nausea after first dose.",
                                created_at: new Date("2026-10-07T12:00:00Z"),
                            };
                        }),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                }),
            ),
        } as unknown as PrismaClient;

        const amendment = await createAmendment(
            prismaMock,
            10,
            100,
            "Addendum: patient reported mild nausea after first dose.",
        );

        // 13 & 17: consultation table is NEVER updated!
        expect(updateConsultationMock).not.toHaveBeenCalled();

        // 14. Amendment is appended
        expect(amendment.id).toBe(1);
        expect(amendment.consultation_id).toBe(100);

        // 15. Amendment records author
        expect(amendment.author_user_id).toBe(10);
        expect(amendment.author_name).toBe("Dr. Jane Smith");

        // 16. Amendment records timestamp
        expect(amendment.created_at).toBe("2026-10-07T12:00:00.000Z");
        expect(amendment.text).toBe("Addendum: patient reported mild nausea after first dose.");
    });

    test("18 & 19. Multiple amendments can be appended without overwriting existing amendments", async () => {
        const storedAmendments: Array<{
            id: number;
            consultation_id: number;
            author_user_id: number;
            text: string;
            created_at: Date;
        }> = [];

        let nextId = 1;

        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1, "Dr. Jane Smith")),
            },
            consultations: {
                findUnique: mock(async () => createCompletedConsultationMock(1, 100)),
            },
            $transaction: mock(async (callback: (tx: unknown) => Promise<unknown>) =>
                callback({
                    consultation_amendments: {
                        create: mock(
                            async (args: {
                                data: {
                                    consultation_id: number;
                                    author_user_id: number;
                                    text: string;
                                };
                            }) => {
                                const row = {
                                    id: nextId++,
                                    consultation_id: args.data.consultation_id,
                                    author_user_id: args.data.author_user_id,
                                    text: args.data.text,
                                    created_at: new Date(Date.now() + nextId * 1000),
                                };
                                storedAmendments.push(row);
                                return row;
                            },
                        ),
                    },
                    audit_logs: { create: mock(async () => ({})) },
                }),
            ),
        } as unknown as PrismaClient;

        // Append first amendment
        const first = await createAmendment(prismaMock, 10, 100, "First note on lab result.");
        expect(first.id).toBe(1);
        expect(first.text).toBe("First note on lab result.");

        // Append second amendment
        const second = await createAmendment(
            prismaMock,
            10,
            100,
            "Second note on telephone consultation.",
        );
        expect(second.id).toBe(2);
        expect(second.text).toBe("Second note on telephone consultation.");

        // Verify both amendments exist separately and first was not overwritten
        expect(storedAmendments).toHaveLength(2);
        expect(storedAmendments[0]?.text).toBe("First note on lab result.");
        expect(storedAmendments[1]?.text).toBe("Second note on telephone consultation.");
    });

    test("20. Cannot append amendment to an incomplete (active) consultation", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(1)),
            },
            consultations: {
                // completed_at is null
                findUnique: mock(async () => createActiveConsultationMock(1, 100)),
            },
        } as unknown as PrismaClient;

        try {
            await createAmendment(prismaMock, 10, 100, "Early amendment text");
            expect().fail("Should have thrown 409 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(409);
            expect(httpErr.code).toBe("CONSULTATION_NOT_COMPLETED");
            expect(httpErr.message).toBe("Amendments can only be added to completed consultations");
        }
    });

    test("20. Unauthorized doctor cannot create amendment for another doctor's consultation", async () => {
        const prismaMock = {
            doctors: {
                findUnique: mock(async () => createDoctorMock(2, "Dr. Someone Else")),
            },
            consultations: {
                // Doctor 1's consultation
                findUnique: mock(async () => createCompletedConsultationMock(1, 100)),
            },
        } as unknown as PrismaClient;

        try {
            await createAmendment(prismaMock, 20, 100, "Unauthorized amendment");
            expect().fail("Should have thrown 403 HttpError");
        } catch (err) {
            expect(err).toBeInstanceOf(HttpError);
            const httpErr = err as HttpError;
            expect(httpErr.status).toBe(403);
            expect(httpErr.code).toBe("FORBIDDEN");
            expect(httpErr.message).toBe("You are not the doctor for this consultation");
        }
    });
});

describe("Consultation Detail endpoint service", () => {
    test("Doctor can fetch consultation detail with prescription and amendments", async () => {
        const audited: Array<{ entity_type: string; entity_id: number | null }> = [];
        const createAudit = mock(
            async (args: { data: { entity_type: string; entity_id: number | null } }) => {
                audited.push(args.data);
                return {};
            },
        );
        const prismaMock = {
            audit_logs: { create: createAudit },
            doctors: {
                findUnique: mock(async () => createDoctorMock(1, "Dr. Jane Smith")),
            },
            consultations: {
                findUnique: mock(async () => ({
                    id: 100,
                    appointment_id: 200,
                    chief_complaint: "Persistent headache",
                    findings: "Normal visual acuity",
                    diagnosis: "Tension headache",
                    advice: "Adequate sleep and stress management",
                    follow_up_date: new Date("2026-10-20"),
                    completed_at: new Date("2026-10-07T11:00:00Z"),
                    created_at: new Date("2026-10-07T10:00:00Z"),
                    appointments: {
                        doctor_id: 1,
                        patient_id: 42,
                        doctors: {
                            registration_no: "DOC-12345",
                            users: { name: "Dr. Jane Smith" },
                        },
                        patients: { name: "Asha Rao" },
                    },
                    prescriptions: {
                        id: 5,
                        consultation_id: 100,
                        issued_at: new Date("2026-10-07T10:45:00Z"),
                        deleted_at: null,
                        prescription_items: [
                            {
                                id: 1,
                                drug_name: "Ibuprofen",
                                strength: "400mg",
                                dose: "1 tablet",
                                frequency: "SOS",
                                duration_days: 5,
                                instructions: "Take after food",
                                medicine_id: null,
                            },
                        ],
                    },
                    consultation_amendments: [
                        {
                            id: 1,
                            text: "Advised patient to keep a headache diary.",
                            created_at: new Date("2026-10-07T11:30:00Z"),
                            users: { name: "Dr. Jane Smith" },
                        },
                    ],
                })),
            },
        } as unknown as PrismaClient;

        const detail = await getConsultationDetail(prismaMock, 10, 100);

        expect(detail.id).toBe(100);
        expect(detail.chief_complaint).toBe("Persistent headache");
        expect(detail.doctor_name).toBe("Dr. Jane Smith");
        expect(detail.patient_name).toBe("Asha Rao");
        expect(detail.prescription).not.toBeNull();
        expect(detail.prescription?.items).toHaveLength(1);
        expect(detail.prescription?.items[0]?.drug_name).toBe("Ibuprofen");
        expect(detail.amendments).toHaveLength(1);
        expect(detail.amendments[0]?.text).toBe("Advised patient to keep a headache diary.");
        expect(audited).toEqual([
            expect.objectContaining({ entity_type: "consultations", entity_id: 100 }),
            expect.objectContaining({ entity_type: "prescriptions", entity_id: 5 }),
        ]);
    });
});

const consultation = {
    id: 7,
    appointment_id: 12,
    chief_complaint: "Headache",
    findings: null,
    diagnosis: null,
    advice: null,
    follow_up_date: null,
    completed_at: null,
    deleted_at: null,
};

const appointment = {
    id: 12,
    patient_id: 31,
    status: "IN_CONSULTATION",
    doctors: { consultation_fee_minor: 85000n },
};

const createMock = (tx: Record<string, unknown>): PrismaClient =>
    ({
        doctors: { findUnique: mock(async () => ({ id: 4, users: { name: "Dr. Test" } })) },
        $transaction: mock(async (callback: (transaction: unknown) => Promise<unknown>) =>
            callback(tx),
        ),
    }) as unknown as PrismaClient;

describe("consultation workflow", () => {
    test("opens a consultation for a checked-in appointment", async () => {
        const createConsultation = mock(async () => consultation);
        const updateAppointment = mock(async () => ({ count: 1 }));
        const prisma = createMock({
            appointments: {
                findFirst: mock(async () => ({ ...appointment, status: "CHECKED_IN" })),
                updateMany: updateAppointment,
            },
            consultations: { create: createConsultation },
            audit_logs: { create: mock(async () => ({})) },
        });

        const result = await openConsultation(
            prisma,
            12,
            99,
            { chiefComplaint: "Headache" },
            "203.0.113.4",
        );

        expect(result).toMatchObject({ id: 7, appointmentId: 12, chiefComplaint: "Headache" });
        expect(updateAppointment).toHaveBeenCalledTimes(1);
        expect(createConsultation).toHaveBeenCalledTimes(1);
    });

    test("opens a consultation only from a checked-in appointment", async () => {
        const createConsultation = mock(async () => consultation);
        const updateAppointment = mock(async () => ({ count: 1 }));
        const prisma = createMock({
            appointments: {
                findFirst: mock(async () => ({ ...appointment, status: "BOOKED" })),
                updateMany: updateAppointment,
            },
            consultations: { create: createConsultation },
        });

        await expect(
            openConsultation(prisma, 12, 99, { chiefComplaint: "Headache" }, undefined),
        ).rejects.toMatchObject({ status: 409 });
        expect(updateAppointment).not.toHaveBeenCalled();
        expect(createConsultation).not.toHaveBeenCalled();
    });

    test("completes the appointment and posts the consultation fee once", async () => {
        const createInvoice = mock(async () => ({ id: 55 }));
        const createAudit = mock(async () => ({}));
        const prisma = createMock({
            consultations: {
                findFirst: mock(async () => ({ ...consultation, appointments: appointment })),
                updateMany: mock(async () => ({ count: 1 })),
            },
            appointments: { updateMany: mock(async () => ({ count: 1 })) },
            invoices: { create: createInvoice },
            audit_logs: { create: createAudit },
        });

        const result = await completeConsultation(prisma, 7, 99, "203.0.113.4");

        expect(result).toMatchObject({
            consultation: { id: 7, appointmentId: 12 },
            appointmentStatus: "COMPLETED",
            invoiceId: 55,
            feeMinor: "85000",
        });
        expect(createInvoice).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    patient_id: 31,
                    total_minor: 85000n,
                    invoice_line_items: {
                        create: expect.objectContaining({
                            source_type: "CONSULTATION",
                            source_id: 7,
                            amount_minor: 85000n,
                        }),
                    },
                }),
            }),
        );
        expect(createAudit).toHaveBeenCalledTimes(3);
        expect(createAudit).toHaveBeenCalledWith({
            data: expect.objectContaining({
                actor_user_id: 99,
                action: "CREATE",
                entity_type: "invoices",
                entity_id: 55,
                after_json: { total_minor: "85000", source_type: "CONSULTATION" },
                ip_address: "203.0.113.4",
            }),
        });
    });

    test("does not post an invoice when the consultation was already completed", async () => {
        const createInvoice = mock(async () => ({ id: 55 }));
        const prisma = createMock({
            consultations: {
                findFirst: mock(async () => ({ ...consultation, appointments: appointment })),
                updateMany: mock(async () => ({ count: 0 })),
            },
            appointments: { updateMany: mock(async () => ({ count: 1 })) },
            invoices: { create: createInvoice },
        });

        await expect(completeConsultation(prisma, 7, 99, undefined)).rejects.toMatchObject({
            status: 409,
        });
        expect(createInvoice).not.toHaveBeenCalled();
    });
});

describe("consultation screens", () => {
    test("limits the worklist query to the signed-in doctor's checked-in patients", async () => {
        const findAppointments = mock(async () => [
            {
                id: 12,
                starts_at: new Date("2026-11-01T10:00:00Z"),
                status: "CHECKED_IN",
                patients: { name: "Synthetic Patient" },
                consultations: null,
            },
        ]);
        const prisma = createMock({ appointments: { findMany: findAppointments } });
        Object.assign(prisma, { appointments: { findMany: findAppointments } });

        const result = await getDoctorConsultationWorklist(prisma, 10);

        expect(findAppointments).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    doctor_id: 4,
                    status: { in: ["CHECKED_IN", "IN_CONSULTATION"] },
                }),
            }),
        );
        expect(result).toEqual([
            {
                appointment_id: 12,
                patient_name: "Synthetic Patient",
                starts_at: "2026-11-01T10:00:00.000Z",
                status: "CHECKED_IN",
                consultation_id: null,
            },
        ]);
    });

    test("rejects edits to a completed consultation", async () => {
        const findConsultation = mock(async () => ({
            id: 7,
            chief_complaint: "Headache",
            findings: null,
            diagnosis: null,
            advice: null,
            follow_up_date: null,
            completed_at: new Date(),
            appointments: { doctor_id: 4 },
        }));
        const update = mock(async () => consultation);
        const prisma = createMock({ consultations: { update } });
        Object.assign(prisma, { consultations: { findUnique: findConsultation } });

        await expect(
            updateConsultation(prisma, 7, 10, { chiefComplaint: "Changed note" }),
        ).rejects.toMatchObject({ status: 409 });
        expect(update).not.toHaveBeenCalled();
    });

    test("does not overwrite a consultation completed after the initial read", async () => {
        const findConsultation = mock(async () => ({
            id: 7,
            chief_complaint: "Headache",
            findings: null,
            diagnosis: null,
            advice: null,
            follow_up_date: null,
            completed_at: null,
            appointments: { doctor_id: 4 },
        }));
        const updateMany = mock(async () => ({ count: 0 }));
        const prisma = createMock({ consultations: { updateMany } });
        Object.assign(prisma, { consultations: { findUnique: findConsultation } });

        await expect(
            updateConsultation(prisma, 7, 10, { chiefComplaint: "Changed note" }),
        ).rejects.toMatchObject({ status: 409 });
        expect(updateMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { id: 7, completed_at: null } }),
        );
    });

    test("does not let a patient read another patient's prescription", async () => {
        const prisma = {
            doctors: { findUnique: mock(async () => null) },
            patients: { findUnique: mock(async () => ({ id: 99 })) },
            consultations: {
                findUnique: mock(async () => ({ appointments: { doctor_id: 4, patient_id: 42 } })),
            },
        } as unknown as PrismaClient;

        await expect(getConsultationDetail(prisma, 77, 7)).rejects.toMatchObject({ status: 403 });
    });
});
