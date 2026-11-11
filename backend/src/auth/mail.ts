import { createTransport } from "nodemailer";
import type { AuthConfig } from "./config.js";

export interface OutgoingMail {
    to: string;
    subject: string;
    text?: string;
    html?: string;
}

export type MailConfig =
    | { transport: "smtp"; host: string; port: number; user: string; password: string; from: string; resetUrl: string }
    | { transport: "proxy"; proxyUrl: string; proxyKey: string; from: string; resetUrl: string };

const parseFrom = (from: string): { name: string | undefined; email: string } => {
    const match = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
    const email = match?.[2];
    if (email === undefined) {
        return { name: undefined, email: from.trim() };
    }
    return { name: match?.[1]?.trim() || undefined, email: email.trim() };
};

export const sendMail = async (mail: MailConfig, message: OutgoingMail): Promise<void> => {
    if (mail.transport === "proxy") {
        const response = await fetch(mail.proxyUrl, {
            method: "POST",
            headers: { "content-type": "application/json", "x-api-key": mail.proxyKey },
            body: JSON.stringify({ from: parseFrom(mail.from), ...message }),
            signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) {
            const detail = (await response.text()).slice(0, 200);
            throw new Error(`Mail proxy responded ${response.status}: ${detail}`);
        }
        return;
    }

    const transporter = createTransport({
        host: mail.host,
        port: mail.port,
        secure: mail.port === 465,
        auth: { user: mail.user, pass: mail.password },
    });
    await transporter.sendMail({ from: mail.from, ...message });
};
