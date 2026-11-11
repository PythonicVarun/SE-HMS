import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const databaseUrl = process.env.HMS_PERF_DATABASE_URL;
const doctorId = Number(process.env.HMS_PERF_DOCTOR_ID);
const bookedByUserId = Number(process.env.HMS_PERF_BOOKED_BY_USER_ID);
if (!databaseUrl || !doctorId || !bookedByUserId) {
    throw new Error("Set HMS_PERF_DATABASE_URL, HMS_PERF_DOCTOR_ID and HMS_PERF_BOOKED_BY_USER_ID");
}
const databaseName = new URL(databaseUrl).pathname.slice(1);
if (!databaseName.includes("perf")) {
    throw new Error("HMS_PERF_DATABASE_URL must point to a database whose name contains 'perf'");
}

const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });
const prefix = "HMSPERF";
const patientCount = 5_000;
const appointmentCount = 20_000;

try {
    const [doctor, actor, patients, appointments] = await Promise.all([
        prisma.doctors.findUnique({ where: { id: doctorId }, select: { id: true } }),
        prisma.users.findUnique({ where: { id: bookedByUserId }, select: { id: true } }),
        prisma.patients.count({ where: { mrn: { startsWith: prefix } } }),
        prisma.appointments.count({ where: { reason: prefix } }),
    ]);
    if (!doctor || !actor) throw new Error("The configured doctor or booking user does not exist");
    if (patients !== 0 || appointments !== 0) {
        if (patients === patientCount && appointments === appointmentCount) {
            console.log("Performance dataset already exists; left it unchanged.");
            process.exitCode = 0;
        } else {
            throw new Error(
                "Partial HMSPERF data exists; inspect the performance database before seeding again",
            );
        }
    } else {
        await prisma.patients.createMany({
            data: Array.from({ length: patientCount }, (_, index) => ({
                mrn: `${prefix}${String(index + 1).padStart(5, "0")}`,
                name: `Synthetic Patient ${String(index + 1).padStart(5, "0")}`,
                date_of_birth: new Date(
                    Date.UTC(1980 + (index % 30), index % 12, (index % 27) + 1),
                ),
                gender: (["FEMALE", "MALE", "OTHER"] as const)[index % 3] ?? "FEMALE",
            })),
        });
        const seededPatients = await prisma.patients.findMany({
            where: { mrn: { startsWith: prefix } },
            select: { id: true },
            orderBy: { mrn: "asc" },
        });
        const start = Date.UTC(2020, 0, 1);
        for (let offset = 0; offset < appointmentCount; offset += 1_000) {
            await prisma.appointments.createMany({
                data: Array.from(
                    { length: Math.min(1_000, appointmentCount - offset) },
                    (_, batchIndex) => {
                        const index = offset + batchIndex;
                        const startsAt = new Date(start + index * 60_000);
                        const patient = seededPatients[index % patientCount];
                        if (!patient)
                            throw new Error("Seeded patient lookup returned an incomplete dataset");
                        return {
                            patient_id: patient.id,
                            doctor_id: doctor.id,
                            booked_by_user_id: actor.id,
                            starts_at: startsAt,
                            ends_at: new Date(startsAt.getTime() + 30 * 60_000),
                            reason: prefix,
                        };
                    },
                ),
            });
        }
        console.log(
            `Seeded ${patientCount} synthetic patients and ${appointmentCount} appointments.`,
        );
    }
} finally {
    await prisma.$disconnect();
}
