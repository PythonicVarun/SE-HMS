import { type PublicOverviewResponse, publicOverviewResponseSchema } from "@hms/shared";
import type { PrismaClient } from "../generated/prisma/client.js";

const HOSPITAL_TIME_ZONE = "Asia/Kolkata";
const HOSPITAL_UTC_OFFSET = "+05:30";

export const getPublicOverview = async (
    prisma: PrismaClient,
    now: Date = new Date(),
): Promise<PublicOverviewResponse> => {
    const date = new Intl.DateTimeFormat("en-CA", {
        timeZone: HOSPITAL_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(now);
    const start = new Date(`${date}T00:00:00${HOSPITAL_UTC_OFFSET}`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);

    const [departments, activeDoctors, registeredPatients, appointmentsToday, availableBeds] =
        await Promise.all([
            prisma.departments.findMany({
                orderBy: { name: "asc" },
                select: {
                    id: true,
                    name: true,
                    description: true,
                    specialisations: { select: { name: true }, orderBy: { name: "asc" } },
                },
            }),
            prisma.doctors.count({ where: { status: "ACTIVE" } }),
            prisma.patients.count({ where: { deleted_at: null } }),
            prisma.appointments.count({
                where: {
                    starts_at: { gte: start, lt: end },
                    status: { not: "CANCELLED" },
                },
            }),
            prisma.beds.count({ where: { status: "AVAILABLE" } }),
        ]);

    return publicOverviewResponseSchema.parse({
        departments: departments.map((department) => ({
            ...department,
            specialisations: department.specialisations.map(({ name }) => name),
        })),
        active_doctors: activeDoctors,
        registered_patients: registeredPatients,
        appointments_today: appointmentsToday,
        available_beds: availableBeds,
    });
};
