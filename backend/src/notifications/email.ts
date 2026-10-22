import { createTransport } from "nodemailer";
import type { AuthConfig } from "../auth/config.js";
import type { PrismaClient } from "../generated/prisma/client.js";

type AppointmentEmailEvent = "confirmed" | "cancelled" | "rescheduled";

const sendEmail = async (
    config: AuthConfig,
    event: string,
    recipient: string | null,
    subject: string,
    text: string,
): Promise<void> => {
    if (recipient === null) {
        console.error("Notification email delivery failed", {
            event,
            error: "Recipient email is missing",
        });
        return;
    }

    try {
        if (config.mail === undefined) {
            throw new Error("SMTP is not configured");
        }
        const transporter = createTransport({
            host: config.mail.host,
            port: config.mail.port,
            secure: config.mail.port === 465,
            auth: { user: config.mail.user, pass: config.mail.password },
        });
        await transporter.sendMail({ from: config.mail.from, to: recipient, subject, text });
    } catch (error) {
        console.error("Notification email delivery failed", {
            event,
            error: error instanceof Error ? error.message : String(error),
        });
    }
};

export const notifyAppointmentEmail = async (
    prisma: PrismaClient,
    config: AuthConfig,
    appointmentId: number,
    event: AppointmentEmailEvent,
): Promise<void> => {
    try {
        const appointment = await prisma.appointments.findUnique({
            where: { id: appointmentId },
            select: {
                starts_at: true,
                patients: { select: { users: { select: { email: true } } } },
            },
        });
        if (appointment === null) {
            return;
        }

        const labels: Record<AppointmentEmailEvent, string> = {
            confirmed: "Appointment confirmed",
            cancelled: "Appointment cancelled",
            rescheduled: "Appointment rescheduled",
        };
        const startsAt = appointment.starts_at.toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "Asia/Kolkata",
        });
        await sendEmail(
            config,
            `appointment_${event}`,
            appointment.patients.users?.email ?? null,
            `HMS: ${labels[event]}`,
            `Your appointment scheduled for ${startsAt} has been ${event}. Sign in to HMS for details.`,
        );
    } catch (error) {
        console.error("Notification email delivery failed", {
            event: `appointment_${event}`,
            error: error instanceof Error ? error.message : String(error),
        });
    }
};

export const notifyVerifiedLabReportEmail = async (
    prisma: PrismaClient,
    config: AuthConfig,
    labOrderItemId: number,
): Promise<void> => {
    try {
        const item = await prisma.lab_order_items.findUnique({
            where: { id: labOrderItemId },
            select: {
                verified_at: true,
                lab_orders: {
                    select: { patients: { select: { users: { select: { email: true } } } } },
                },
            },
        });
        if (item?.verified_at === null || item === null) {
            return;
        }

        await sendEmail(
            config,
            "lab_report_verified",
            item.lab_orders.patients.users?.email ?? null,
            "HMS: Lab report verified",
            "Your lab report has been verified and is available in HMS. Sign in to view it.",
        );
    } catch (error) {
        console.error("Notification email delivery failed", {
            event: "lab_report_verified",
            error: error instanceof Error ? error.message : String(error),
        });
    }
};
