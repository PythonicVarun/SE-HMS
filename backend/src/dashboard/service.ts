import type { AuthenticatedPrincipal } from "../auth/middleware.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

const HOSPITAL_TIME_ZONE = "Asia/Kolkata";
const UTC_OFFSET = "+05:30";

const localDate = (date: Date): string =>
    new Intl.DateTimeFormat("en-CA", {
        timeZone: HOSPITAL_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date);

const dayStart = (date: string): Date => new Date(`${date}T00:00:00${UTC_OFFSET}`);
const addDays = (date: string, days: number): string =>
    new Date(Date.parse(`${date}T00:00:00Z`) + days * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10);
const nextDay = (date: string): string => addDays(date, 1);

const appointmentOutput = (appointment: {
    id: number;
    starts_at: Date;
    status: string;
    patients: { name: string };
    doctors?: { users: { name: string } };
}) => ({
    id: appointment.id,
    starts_at: appointment.starts_at.toISOString(),
    status: appointment.status,
    patient_name: appointment.patients.name,
    ...(appointment.doctors === undefined ? {} : { doctor_name: appointment.doctors.users.name }),
});

export const getRoleDashboard = async (
    prisma: PrismaClient,
    principal: AuthenticatedPrincipal,
    now = new Date(),
) => {
    const today = localDate(now);
    const start = dayStart(today);
    const end = dayStart(nextDay(today));
    const weekEnd = dayStart(addDays(today, 7));

    if (principal.role === "DOCTOR") {
        const doctor = await prisma.doctors.findUnique({
            where: { user_id: principal.userId },
            select: { id: true },
        });
        if (doctor === null) throw new HttpError(403, "FORBIDDEN", "Doctor profile was not found");

        const [appointments, followUps, pendingLabResults] = await Promise.all([
            prisma.appointments.findMany({
                where: {
                    doctor_id: doctor.id,
                    starts_at: { gte: start, lt: weekEnd },
                    status: { not: "CANCELLED" },
                    patients: { deleted_at: null },
                },
                orderBy: { starts_at: "asc" },
                select: {
                    id: true,
                    starts_at: true,
                    status: true,
                    patients: { select: { name: true } },
                },
            }),
            prisma.consultations.findMany({
                where: {
                    deleted_at: null,
                    follow_up_date: new Date(`${today}T00:00:00.000Z`),
                    appointments: { doctor_id: doctor.id, patients: { deleted_at: null } },
                },
                orderBy: { created_at: "asc" },
                select: {
                    id: true,
                    appointments: { select: { patients: { select: { name: true } } } },
                },
            }),
            prisma.lab_orders.count({
                where: {
                    ordered_by_doctor_id: doctor.id,
                    status: "RESULT_ENTERED",
                },
            }),
        ]);
        const weekAppointments = appointments.map(appointmentOutput);
        const mappedAppointments = weekAppointments.filter(
            (appointment) => localDate(new Date(appointment.starts_at)) === today,
        );
        return {
            role: "DOCTOR" as const,
            today_appointments: mappedAppointments,
            week_appointments: weekAppointments,
            checked_in: mappedAppointments.filter(
                (appointment) => appointment.status === "CHECKED_IN",
            ),
            follow_ups_due: followUps.map((followUp) => ({
                consultation_id: followUp.id,
                patient_name: followUp.appointments.patients.name,
            })),
            pending_lab_results: pendingLabResults,
        };
    }

    if (principal.role === "RECEPTIONIST") {
        const [appointments, availableBeds, totalBeds, invoices] = await Promise.all([
            prisma.appointments.findMany({
                where: {
                    starts_at: { gte: start, lt: end },
                    status: { not: "CANCELLED" },
                    patients: { deleted_at: null },
                },
                orderBy: { starts_at: "asc" },
                select: {
                    id: true,
                    starts_at: true,
                    status: true,
                    patients: { select: { name: true } },
                    doctors: { select: { users: { select: { name: true } } } },
                },
            }),
            prisma.beds.count({ where: { status: "AVAILABLE" } }),
            prisma.beds.count(),
            prisma.invoices.findMany({
                where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
                orderBy: { issued_at: "asc" },
                take: 10,
                select: {
                    id: true,
                    number: true,
                    total_minor: true,
                    patients: { select: { name: true } },
                    payments: { select: { amount_minor: true } },
                },
            }),
        ]);
        const mappedAppointments = appointments.map(appointmentOutput);
        return {
            role: "RECEPTIONIST" as const,
            today_appointments: mappedAppointments,
            check_in_queue: mappedAppointments.filter(
                (appointment) => appointment.status === "BOOKED",
            ),
            available_beds: availableBeds,
            total_beds: totalBeds,
            unpaid_invoices: invoices.map((invoice) => ({
                id: invoice.id,
                number: invoice.number,
                patient_name: invoice.patients.name,
                total_minor: invoice.total_minor.toString(),
                outstanding_minor: (
                    invoice.total_minor -
                    invoice.payments.reduce((sum, payment) => sum + payment.amount_minor, 0n)
                ).toString(),
            })),
        };
    }

    if (principal.role === "ADMIN" || principal.role === "SUPER_ADMIN") {
        const weekStart = dayStart(
            new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 24 * 60 * 60 * 1000)
                .toISOString()
                .slice(0, 10),
        );
        const monthStart = dayStart(`${today.slice(0, 7)}-01`);
        const [volume, occupiedBeds, totalBeds, revenue, activeUsers] = await Promise.all([
            prisma.$queryRaw<Array<{ date: string; count: number }>>(Prisma.sql`
                SELECT to_char(starts_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS date,
                       COUNT(*)::int AS count
                FROM appointments
                WHERE starts_at >= ${weekStart} AND starts_at < ${end}
                  AND status <> 'CANCELLED'::appointment_status
                GROUP BY date
                ORDER BY date
            `),
            prisma.beds.count({ where: { status: "OCCUPIED" } }),
            prisma.beds.count(),
            prisma.payments.aggregate({
                where: { received_at: { gte: monthStart, lt: end } },
                _sum: { amount_minor: true },
            }),
            prisma.users.count({ where: { status: "ACTIVE" } }),
        ]);
        const counts = new Map(volume.map((day) => [day.date, day.count]));
        const appointmentVolume = Array.from({ length: 7 }, (_, index) => {
            const date = new Date(weekStart.getTime() + index * 24 * 60 * 60 * 1000)
                .toISOString()
                .slice(0, 10);
            return { date, count: counts.get(date) ?? 0 };
        });
        return {
            role: principal.role,
            appointment_volume: appointmentVolume,
            occupied_beds: occupiedBeds,
            total_beds: totalBeds,
            revenue_minor: (revenue._sum.amount_minor ?? 0n).toString(),
            active_users: activeUsers,
        };
    }

    throw new HttpError(403, "FORBIDDEN", "This role does not have a Core dashboard");
};
