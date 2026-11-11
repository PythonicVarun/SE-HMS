// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterEach, describe, expect, mock, test } from "bun:test";
import {
    consultationRequestSchema,
    createDoctorRequestSchema,
    createStaffRequestSchema,
    recordPaymentRequestSchema,
    registerRequestSchema,
} from "@hms/shared";
import { type AuthFormState, validateAuthForm } from "./components/auth-form";
import { createDoctorAccount, createDoctorProfile } from "./lib/admin-doctors";
import { recordInvoicePayment } from "./lib/billing";
import { openConsultation } from "./lib/consultations";

const validAuthForm: AuthFormState = {
    name: "Synthetic Patient",
    email: "patient@example.com",
    password: "Password1",
    confirmPassword: "Password1",
    dateOfBirth: "1990-01-01",
    gender: "OTHER",
    bloodGroup: "",
    phone: "9000000000",
    address: "",
    emergencyContact: "",
    allergies: "",
    chronicConditions: "",
};

const validRegistration = {
    name: validAuthForm.name,
    email: validAuthForm.email,
    password: validAuthForm.password,
    date_of_birth: validAuthForm.dateOfBirth,
    gender: validAuthForm.gender,
    phone: validAuthForm.phone,
};

describe("patient registration validation", () => {
    test("accepts valid registration data", () => {
        expect(registerRequestSchema.safeParse(validRegistration).success).toBe(true);
        expect(validateAuthForm(validAuthForm, "sign-up")).toEqual({});
    });

    test("rejects required fields, malformed email, invalid phone, and invalid dates", () => {
        expect(validateAuthForm({ ...validAuthForm, name: "" }, "sign-up").name).toBeTruthy();
        expect(validateAuthForm({ ...validAuthForm, email: "not-an-email" }, "sign-up").email).toBe(
            "Enter a valid email address.",
        );
        expect(validateAuthForm({ ...validAuthForm, phone: "12" }, "sign-up").phone).toBe(
            "Enter a valid phone number.",
        );
        expect(
            validateAuthForm({ ...validAuthForm, dateOfBirth: "2999-01-01" }, "sign-up")
                .dateOfBirth,
        ).toBe("Date of birth cannot be in the future.");
    });

    test("enforces registration length limits", () => {
        expect(
            registerRequestSchema.safeParse({
                ...validRegistration,
                name: "A",
            }).success,
        ).toBe(false);
        expect(
            registerRequestSchema.safeParse({
                ...validRegistration,
                address: "x".repeat(501),
            }).success,
        ).toBe(false);
        expect(
            registerRequestSchema.safeParse({
                ...validRegistration,
                phone: "9".repeat(31),
            }).success,
        ).toBe(false);
    });
});

describe("doctor management validation and submission", () => {
    afterEach(() => {
        mock.restore();
    });

    test("validates required, numeric, and length constraints", () => {
        expect(
            createStaffRequestSchema.safeParse({
                name: "Synthetic Doctor",
                email: "doctor@example.com",
                password: "Doctor123",
                role: "DOCTOR",
            }).success,
        ).toBe(true);
        expect(
            createDoctorRequestSchema.safeParse({
                user_id: 1,
                specialisation_id: 2,
                qualification: "MD",
                registration_no: "REG-001",
                years_experience: 101,
                consultation_fee_minor: 50000,
            }).success,
        ).toBe(false);
        expect(
            createDoctorRequestSchema.safeParse({
                user_id: 1,
                specialisation_id: 2,
                qualification: "",
                registration_no: "REG-001",
                years_experience: 5,
                consultation_fee_minor: -1,
            }).success,
        ).toBe(false);
    });

    test("submits a valid doctor account and profile through the API clients", async () => {
        const fetchMock = mock((input: RequestInfo | URL) => {
            const path = String(input);
            const body = path.includes("/accounts")
                ? { id: 11 }
                : { id: 12, user_id: 11, specialisation_id: 2 };
            return Promise.resolve(
                new Response(JSON.stringify(body), {
                    status: 201,
                    headers: { "content-type": "application/json" },
                }),
            );
        });
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        expect(
            await createDoctorAccount({
                name: "Synthetic Doctor",
                email: "doctor@example.com",
                password: "Doctor123",
            }),
        ).toEqual({ id: 11 });
        expect(
            await createDoctorProfile({
                user_id: 11,
                specialisation_id: 2,
                qualification: "MD",
                registration_no: "REG-001",
                years_experience: 5,
                consultation_fee_minor: 50000,
                bio: undefined,
            }),
        ).toMatchObject({ id: 12 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});

describe("consultation validation and submission", () => {
    afterEach(() => {
        mock.restore();
    });

    test("requires a chief complaint, validates its maximum length, and validates dates", () => {
        expect(
            consultationRequestSchema.safeParse({
                chiefComplaint: "Routine review",
                followUpDate: "2099-01-15",
            }).success,
        ).toBe(true);
        expect(consultationRequestSchema.safeParse({ chiefComplaint: "" }).success).toBe(false);
        expect(
            consultationRequestSchema.safeParse({
                chiefComplaint: "x".repeat(2001),
            }).success,
        ).toBe(false);
        expect(
            consultationRequestSchema.safeParse({
                chiefComplaint: "Routine review",
                followUpDate: "not-a-date",
            }).success,
        ).toBe(false);
    });

    test("submits valid consultation data and displays API validation failures", async () => {
        let requestCount = 0;
        const fetchMock = mock((_input: RequestInfo | URL) => {
            requestCount += 1;
            if (requestCount === 1) {
                return Promise.resolve(
                    new Response(
                        JSON.stringify({
                            id: 21,
                            appointmentId: 7,
                            chiefComplaint: "Routine review",
                            findings: null,
                            diagnosis: null,
                            advice: null,
                            followUpDate: null,
                            completedAt: null,
                        }),
                        { status: 201, headers: { "content-type": "application/json" } },
                    ),
                );
            }
            return Promise.resolve(
                new Response(
                    JSON.stringify({
                        error: { code: "VALIDATION_ERROR", message: "Invalid consultation" },
                    }),
                    { status: 422, headers: { "content-type": "application/json" } },
                ),
            );
        });
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        await expect(
            openConsultation(7, { chiefComplaint: "Routine review" }),
        ).resolves.toMatchObject({ id: 21 });
        await expect(openConsultation(7, { chiefComplaint: "Valid request" })).rejects.toThrow(
            "Invalid consultation",
        );
    });
});

describe("billing payment validation", () => {
    afterEach(() => {
        mock.restore();
    });

    test("requires a positive numeric amount, supported method, and bounded reference", () => {
        const valid = {
            amount_minor: "12500",
            method: "UPI" as const,
            reference: "UPI-0001",
        };
        expect(recordPaymentRequestSchema.safeParse(valid).success).toBe(true);
        expect(recordPaymentRequestSchema.safeParse({ ...valid, amount_minor: "0" }).success).toBe(
            false,
        );
        expect(
            recordPaymentRequestSchema.safeParse({ ...valid, amount_minor: "12.50" }).success,
        ).toBe(false);
        expect(
            recordPaymentRequestSchema.safeParse({ ...valid, reference: "x".repeat(121) }).success,
        ).toBe(false);
    });

    test("surfaces billing API validation errors", async () => {
        globalThis.fetch = mock(() =>
            Promise.resolve(
                new Response(
                    JSON.stringify({
                        error: { code: "PAYMENT_INVALID", message: "Payment exceeds balance" },
                    }),
                    { status: 422, headers: { "content-type": "application/json" } },
                ),
            ),
        ) as typeof globalThis.fetch;

        await expect(
            recordInvoicePayment(9, {
                amount_minor: "12500",
                method: "CARD",
                reference: "CARD-0001",
            }),
        ).rejects.toThrow("Payment exceeds balance");
    });
});
