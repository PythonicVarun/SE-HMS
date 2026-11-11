// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { isAuthenticationPath, isPublicPath } from "../root";
import { isAdmin } from "./admin.users";
import { canAccessConsultations } from "./consultations";

describe("protected route access", () => {
    test("recognizes public and protected pages", () => {
        expect(isPublicPath("/login")).toBe(true);
        expect(isPublicPath("/doctors/1")).toBe(true);
        expect(isAuthenticationPath("/login")).toBe(true);
        expect(isAuthenticationPath("/register")).toBe(true);
        expect(isPublicPath("/dashboard")).toBe(false);
        
    });

    test("allows only admins into admin pages", () => {
        expect(isAdmin("ADMIN")).toBe(true);
        expect(isAdmin("SUPER_ADMIN")).toBe(true);
        expect(isAdmin("PATIENT")).toBe(false);
        expect(isAdmin("RECEPTIONIST")).toBe(false);
    });

    test("allows clinical consultation access only to doctors or patient owners", () => {
        expect(canAccessConsultations("DOCTOR", 99)).toBe(true);
        expect(canAccessConsultations("RECEPTIONIST", 99)).toBe(false);
        expect(canAccessConsultations("PATIENT", null)).toBe(false);
        expect(canAccessConsultations("PATIENT", 99)).toBe(true);
    });
});
