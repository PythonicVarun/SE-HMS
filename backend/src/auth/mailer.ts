import type { PasswordResetMailer } from "./service.js";

/** HTTP mail gateway adapter. Configuration stays optional for local development. */
export const createPasswordResetMailer = (): PasswordResetMailer => ({
    async send(input): Promise<void> {
        const apiKey = process.env.RESEND_API_KEY;
        const from = process.env.EMAIL_FROM;
        if (apiKey === undefined || from === undefined) {
            throw new Error(
                "RESEND_API_KEY and EMAIL_FROM must be configured to send password reset email",
            );
        }
        const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                from,
                to: input.recipientEmail,
                subject: input.subject,
                text: input.text,
                html: input.html,
            }),
        });
        if (!response.ok) {
            throw new Error(`Password reset email delivery failed with status ${response.status}`);
        }
    },
});
