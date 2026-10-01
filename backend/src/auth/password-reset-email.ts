export interface PasswordResetEmailInput {
    recipientName: string;
    resetUrl: string;
    expiresInMinutes: number;
}

export interface PasswordResetEmail {
    subject: string;
    text: string;
    html: string;
}

const escapeHtml = (value: string): string =>
    value.replace(
        /[&<>'"]/g,
        (character) =>
            ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                "'": "&#39;",
                '"': "&quot;",
            })[character] ?? character,
    );

export const createPasswordResetEmail = ({
    recipientName,
    resetUrl,
    expiresInMinutes,
}: PasswordResetEmailInput): PasswordResetEmail => {
    const greetingName = recipientName.trim().length > 0 ? recipientName.trim() : "there";
    const safeRecipientName = escapeHtml(greetingName);
    const safeResetUrl = escapeHtml(resetUrl);
    const subject = "Reset your Hospital Management System password";

    const text = `Hello ${greetingName},

We received a request to reset your Hospital Management System password.

Reset your password using the link below:
${resetUrl}

SECURITY NOTICE:
- This link expires in ${expiresInMinutes} minutes and can only be used once.
- If you did not request this password reset, you can safely ignore this email. Your account remains secure.
- For your security, never forward or share this link with anyone.

---
Hospital Management System (HMS)
This is an automated system email. Please do not reply directly.`;

    const html = `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta http-equiv="X-UA-Compatible" content="IE=edge" />
        <title>${subject}</title>
    </head>
    <body style="margin: 0; padding: 0; background-color: #f2f5f7; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; color: #222932;">
        <!-- Preheader text (preview snippet in inbox) -->
        <div style="display: none; font-size: 1px; color: #f2f5f7; line-height: 1px; max-height: 0px; max-width: 0px; opacity: 0; overflow: hidden; mso-hide: all;">
            Reset your HMS password. This link expires in ${expiresInMinutes} minutes.
        </div>
        <div style="background-color: #f2f5f7; padding: 40px 16px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e5e8eb; border-radius: 12px; overflow: hidden; border-spacing: 0;">
                <!-- Hospital Brand Top Accent Stripe -->
                <tr>
                    <td style="height: 4px; background-color: #006dda; font-size: 0; line-height: 0;">&nbsp;</td>
                </tr>
                <!-- Brand Header -->
                <tr>
                    <td style="padding: 28px 32px 20px 32px; border-bottom: 1px solid #e5e8eb;">
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
                            <tr>
                                <td style="vertical-align: middle;">
                                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                        <tr>
                                            <td style="vertical-align: middle; width: 40px;">
                                                <div style="display: inline-block; width: 40px; height: 40px; background-color: #006dda; border-radius: 10px; text-align: center; line-height: 40px; vertical-align: middle;">
                                                    <span style="color: #ffffff; font-size: 24px; font-weight: 700; line-height: 40px; vertical-align: middle; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">+</span>
                                                </div>
                                            </td>
                                            <td style="vertical-align: middle; padding-left: 12px;">
                                                <span style="display: block; font-size: 18px; font-weight: 700; color: #0f171e; letter-spacing: -0.02em; line-height: 1.2;">HMS</span>
                                                <span style="display: block; font-size: 12px; color: #6c747d; font-weight: 500; line-height: 1.2; margin-top: 2px;">Hospital Management System</span>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                                <td style="text-align: right; vertical-align: middle;">
                                    <span style="display: inline-block; padding: 4px 10px; background-color: #edf7ff; border: 1px solid #b8ddff; border-radius: 9999px; font-size: 11px; font-weight: 600; color: #006dda; letter-spacing: 0.02em; text-transform: uppercase;">Security</span>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
                <!-- Content Body -->
                <tr>
                    <td style="padding: 32px 32px 28px 32px;">
                        <h1 style="margin: 0 0 16px 0; font-size: 24px; font-weight: 600; line-height: 1.3; color: #0f171e; letter-spacing: -0.02em;">Reset your password</h1>
                        <p style="margin: 0 0 12px 0; font-size: 15px; line-height: 1.6; color: #222932;">Hello ${safeRecipientName},</p>
                        <p style="margin: 0 0 24px 0; font-size: 15px; line-height: 1.6; color: #4d555d;">We received a request to reset the password for your Hospital Management System account. Use the button below to choose a new password.</p>
                        <!-- Reset Button -->
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin: 28px 0;">
                            <tr>
                                <td align="center">
                                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                                        <tr>
                                            <td align="center" style="border-radius: 8px; background-color: #006dda;">
                                                <a href="${safeResetUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background-color: #006dda; color: #ffffff; font-size: 15px; font-weight: 600; text-decoration: none; padding: 13px 26px; border-radius: 8px; line-height: 1.2; letter-spacing: 0.01em;">Reset password</a>
                                            </td>
                                        </tr>
                                    </table>
                                </td>
                            </tr>
                        </table>
                        <!-- Expiry and Security Notice Box -->
                        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color: #fff8ea; border: 1px solid #ffdc9c; border-radius: 10px; margin: 24px 0 28px 0;">
                            <tr>
                                <td style="padding: 16px 18px;">
                                    <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; color: #83410e;">Security Notice</p>
                                    <p style="margin: 0 0 8px 0; font-size: 13px; line-height: 1.5; color: #83410e;">This password reset link will expire in <strong>${expiresInMinutes} minutes</strong> and can only be used once.</p>
                                    <p style="margin: 0; font-size: 13px; line-height: 1.5; color: #83410e;">If you did not request this change, you can safely ignore this email. Your current password remains secure.</p>
                                </td>
                            </tr>
                        </table>
                        <!-- Fallback URL Section -->
                        <div style="border-top: 1px solid #e5e8eb; padding-top: 20px;">
                            <p style="margin: 0 0 8px 0; font-size: 13px; line-height: 1.5; color: #6c747d;">If the button above does not work, copy and paste this link into your browser:</p>
                            <div style="background-color: #f2f5f7; border: 1px solid #e5e8eb; border-radius: 8px; padding: 10px 14px; word-break: break-all;">
                                <a href="${safeResetUrl}" target="_blank" rel="noopener noreferrer" style="color: #005bb7; font-size: 12px; line-height: 1.5; text-decoration: underline; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;">${safeResetUrl}</a>
                            </div>
                        </div>
                    </td>
                </tr>
                <!-- Footer -->
                <tr>
                    <td style="border-top: 1px solid #e5e8eb; background-color: #f9fafb; padding: 22px 32px;">
                        <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: 600; color: #4d555d;">Hospital Management System · Secure Clinical Portal</p>
                        <p style="margin: 0 0 6px 0; font-size: 11px; line-height: 1.5; color: #9aa1a9;">Confidentiality Notice: This message contains confidential information intended solely for authorized HMS users. If received in error, please disregard.</p>
                        <p style="margin: 0; font-size: 11px; line-height: 1.5; color: #9aa1a9;">This is an automated system email. Please do not reply directly to this message.</p>
                    </td>
                </tr>
            </table>
        </div>
    </body>
</html>`;

    return { subject, text, html };
};
