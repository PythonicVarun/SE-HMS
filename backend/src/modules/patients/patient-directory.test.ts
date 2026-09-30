// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { patientRecordPolicyForRole } from "./patient-directory.service.js";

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
