// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, mock, test } from "bun:test";
import type { PrismaClient } from "../generated/prisma/client.js";
import { getPatientProfile, patientRecordPolicyForRole } from "./directory.service.js";

describe("patientRecordPolicyForRole", () => {
    test("limits patient records to the patient's own account", () => {
        expect(patientRecordPolicyForRole("PATIENT")).toEqual({
            scope: "self",
            clinical: true,
            billing: true,
        });
    });

    test("gives doctors clinical access only within their assigned patient scope", () => {
        expect(patientRecordPolicyForRole("DOCTOR")).toEqual({
            scope: "assigned",
            clinical: true,
            billing: false,
        });
    });

    test.each(["RECEPTIONIST", "ADMIN", "SUPER_ADMIN"] as const)(
        "%s can access nonclinical directory and billing data only",
        (role: "RECEPTIONIST" | "ADMIN" | "SUPER_ADMIN") => {
            expect(patientRecordPolicyForRole(role)).toEqual({
                scope: "all",
                clinical: false,
                billing: true,
            });
        },
    );

    test.each(["LAB_TECHNICIAN", "PHARMACIST"] as const)(
        "%s is not granted patient-directory access by default",
        (role: "LAB_TECHNICIAN" | "PHARMACIST") => {
            expect(patientRecordPolicyForRole(role)).toBeNull();
        },
    );
});

test("returns prescription details and audits the clinical records in a patient profile", async () => {
    const audited: Array<{ entity_type: string; entity_id: number | null }> = [];
    const createAudit = mock(
        async (args: { data: { entity_type: string; entity_id: number | null } }) => {
            audited.push(args.data);
            return {};
        },
    );
    const prisma = {
        doctors: { findUnique: mock(async () => ({ id: 3 })) },
        patients: {
            findFirst: mock(async () => ({
                id: 21,
                mrn: "SYNTH-21",
                name: "Synthetic Patient",
                date_of_birth: new Date("1990-01-01"),
                gender: "FEMALE",
                phone: null,
                address: null,
                emergency_contact: null,
            })),
            findUnique: mock(async () => ({
                blood_group: null,
                allergies: null,
                chronic_conditions: null,
            })),
        },
        appointments: { findMany: mock(async () => []) },
        consultations: {
            findMany: mock(async () => [
                {
                    id: 31,
                    chief_complaint: "Synthetic complaint",
                    findings: null,
                    diagnosis: null,
                    advice: null,
                    follow_up_date: null,
                    completed_at: null,
                    prescriptions: {
                        id: 51,
                        deleted_at: null,
                        issued_at: new Date("2026-10-01T11:00:00Z"),
                        prescription_items: [
                            {
                                id: 52,
                                drug_name: "Synthetic medicine",
                                strength: "10 mg",
                                dose: "1 tablet",
                                frequency: "Daily",
                                duration_days: 5,
                                instructions: null,
                            },
                        ],
                    },
                },
            ]),
        },
        lab_orders: {
            findMany: mock(async () => [
                {
                    id: 41,
                    status: "RESULT_ENTERED",
                    ordered_at: new Date("2026-10-01T10:00:00Z"),
                    lab_order_items: [
                        {
                            value: "sensitive unverified result",
                            unit: "mg/dL",
                            reference_range: "3-7",
                            abnormal_flag: true,
                            report_file_url: "https://reports.invalid/result.pdf",
                            lab_tests: { name: "Synthetic test" },
                        },
                    ],
                },
            ]),
        },
        invoices: { findMany: mock(async () => []) },
        audit_logs: { create: createAudit },
    } as unknown as PrismaClient;

    const profile = await getPatientProfile(prisma, { userId: 7, role: "DOCTOR" }, "21");

    expect(profile.consultations[0]?.prescription).toEqual({
        issued_at: "2026-10-01T11:00:00.000Z",
        items: [
            {
                id: 52,
                drug_name: "Synthetic medicine",
                strength: "10 mg",
                dose: "1 tablet",
                frequency: "Daily",
                duration_days: 5,
                instructions: null,
            },
        ],
    });
    expect(profile.lab_reports[0]).toEqual({
        id: 41,
        status: "RESULT_ENTERED",
        ordered_at: "2026-10-01T10:00:00.000Z",
        items: [
            {
                test_name: "Synthetic test",
                value: null,
                unit: null,
                reference_range: "3-7",
                abnormal_flag: false,
                report_file_url: null,
            },
        ],
    });

    expect(audited).toEqual([
        expect.objectContaining({ entity_type: "patients", entity_id: 21 }),
        expect.objectContaining({ entity_type: "consultations", entity_id: 31 }),
        expect.objectContaining({ entity_type: "lab_orders", entity_id: 41 }),
    ]);
});
