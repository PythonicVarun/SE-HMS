// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import { createPasswordResetEmail } from "./password-reset-email.js";

describe("createPasswordResetEmail", () => {
    test("generates complete hospital-themed email with button, expiry, and security notices", () => {
        const result = createPasswordResetEmail({
            recipientName: "Dr. Sarah Connor",
            resetUrl: "http://localhost:5173/reset-password?token=sample-reset-token-123",
            expiresInMinutes: 30,
        });

        expect(result.subject).toBe("Reset your Hospital Management System password");

        // Plain text assertions
        expect(result.text).toContain("Hello Dr. Sarah Connor,");
        expect(result.text).toContain(
            "http://localhost:5173/reset-password?token=sample-reset-token-123",
        );
        expect(result.text).toContain("30 minutes");
        expect(result.text).toContain("SECURITY NOTICE:");
        expect(result.text).toContain("Hospital Management System (HMS)");

        // HTML assertions
        expect(result.html).toContain("<!doctype html>");
        expect(result.html).toContain("HMS");
        expect(result.html).toContain("Hospital Management System");
        expect(result.html).toContain("Hello Dr. Sarah Connor,");
        expect(result.html).toContain(
            'href="http://localhost:5173/reset-password?token=sample-reset-token-123"',
        );
        expect(result.html).toContain("Reset password");
        expect(result.html).toContain("Security Notice");
        expect(result.html).toContain("30 minutes");
        expect(result.html).toContain(
            "If you did not request this change, you can safely ignore this email.",
        );
        expect(result.html).toContain("Confidentiality Notice:");
    });

    test("escapes HTML in recipient name and URL to prevent XSS", () => {
        const result = createPasswordResetEmail({
            recipientName: '<script>alert("xss")</script>',
            resetUrl: 'http://localhost:5173/reset-password?token=123&test="malicious"',
            expiresInMinutes: 15,
        });

        expect(result.html).not.toContain("<script>");
        expect(result.html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
        expect(result.html).toContain("&amp;test=&quot;malicious&quot;");
    });

    test("falls back gracefully when recipient name is blank", () => {
        const result = createPasswordResetEmail({
            recipientName: "   ",
            resetUrl: "http://localhost:5173/reset-password?token=sample",
            expiresInMinutes: 20,
        });

        expect(result.text).toContain("Hello there,");
        expect(result.html).toContain("Hello there,");
    });
});
