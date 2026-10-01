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
    const safeRecipientName = escapeHtml(recipientName);
    const safeResetUrl = escapeHtml(resetUrl);
    const subject = "Reset your HMS password";
    const text = `Hi ${recipientName},

We received a request to reset your Hospital Management System password.

Reset your password: ${resetUrl}

This link expires in ${expiresInMinutes} minutes. If you did not request this, you can safely ignore this email.

Hospital Management System (HMS)`;

    const html = `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>${subject}</title>
    </head>
    <body style="margin:0;background:#f2f5f7;color:#222932;font-family:Arial,sans-serif;">
        <div style="padding:32px 16px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e8eb;border-radius:12px;">
                <tr>
                    <td style="padding:28px 32px 20px;">
                        <div style="display:inline-block;background:#006dda;color:#ffffff;border-radius:10px;padding:10px 13px;font-size:20px;font-weight:700;line-height:1;">+</div>
                        <span style="margin-left:10px;color:#222932;font-size:18px;font-weight:700;vertical-align:top;line-height:40px;">HMS</span>
                    </td>
                </tr>
                <tr>
                    <td style="padding:8px 32px 32px;">
                        <h1 style="margin:0;color:#222932;font-size:26px;line-height:1.25;">Reset your password</h1>
                        <p style="margin:16px 0 0;color:#4d555d;font-size:15px;line-height:1.6;">Hi ${safeRecipientName},</p>
                        <p style="margin:12px 0 0;color:#4d555d;font-size:15px;line-height:1.6;">We received a request to reset your Hospital Management System password. Use the button below to choose a new one.</p>
                        <p style="margin:24px 0;text-align:center;">
                            <a href="${safeResetUrl}" style="display:inline-block;background:#006dda;color:#ffffff;border-radius:8px;padding:13px 22px;font-size:15px;font-weight:700;text-decoration:none;">Reset password</a>
                        </p>
                        <p style="margin:0;color:#6c747d;font-size:13px;line-height:1.6;">This link expires in ${expiresInMinutes} minutes. If you did not request a password reset, you can safely ignore this email.</p>
                        <p style="margin:24px 0 0;color:#6c747d;font-size:13px;line-height:1.6;">If the button does not work, copy and paste this address into your browser:</p>
                        <p style="margin:8px 0 0;word-break:break-all;color:#005bb7;font-size:13px;line-height:1.6;">${safeResetUrl}</p>
                    </td>
                </tr>
                <tr>
                    <td style="border-top: 1px solid #e5e8eb; background-color: #f9fafb; padding: 22px 28px; text-align: center;">
                        <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: 600; color: #4d555d;">HMS / Hospital Management System</p>
                        <p style="margin: 0; font-size: 11px; line-height: 1.5; color: #9aa1a9;">This is an automated system email. Please do not reply directly to this message.</p>
                    </td>

                </tr>
            </table>
        </div>
    </body>
</html>`;

    return { subject, text, html };
};
