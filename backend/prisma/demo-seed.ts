import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL to a disposable demo or test database");
const databaseName = new URL(databaseUrl).pathname.slice(1);
if (!/(demo|test)/i.test(databaseName)) {
    throw new Error("Refusing to seed: database name must contain 'demo' or 'test'");
}

const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });
const prefix = "NFR8DEMO";
const patientCount = 5_000;
const historicalAppointmentCount = 20_000;
const fullyBookedSlotCount = 16;
const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
})
    .format(new Date())
    .split("-")
    .map(Number);
const nextMonday = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
nextMonday.setUTCDate(nextMonday.getUTCDate() + ((8 - nextMonday.getUTCDay()) % 7 || 7));

try {
    const [seedUser, doctor, patients, appointments, invoices] = await Promise.all([
        prisma.users.findFirst({ where: { email: "nfr8-demo-receptionist@example.invalid" } }),
        prisma.doctors.findUnique({
            where: { registration_no: "NFR8-DEMO-DOCTOR" },
            select: { id: true, doctor_availability: { select: { id: true } } },
        }),
        prisma.patients.count({ where: { mrn: { startsWith: prefix } } }),
        prisma.appointments.count({ where: { reason: "NFR8-DEMO" } }),
        prisma.invoices.count({ where: { number: "NFR8-DEMO-OVERDUE" } }),
    ]);

    if (seedUser || patients || appointments || invoices) {
        if (
            seedUser &&
            doctor?.doctor_availability.length === 1 &&
            patients === patientCount + 1 &&
            appointments === historicalAppointmentCount + fullyBookedSlotCount &&
            invoices === 1
        ) {
            console.log("NFR-8 demo dataset already exists; left it unchanged.");
        } else {
            throw new Error("Partial NFR-8 demo data exists; inspect the database before retrying");
        }
    } else {
        const receptionistPasswordHash = await hashPassword(randomUUID());
        await prisma.$transaction(
            async (tx) => {
                const department = await tx.departments.create({
                    data: { name: "NFR-8 Demo Medicine", description: "Synthetic demo department" },
                });
                const specialisation = await tx.specialisations.create({
                    data: { name: "NFR-8 Demo General Medicine", department_id: department.id },
                });
                const [receptionist, doctorUser] = await Promise.all([
                    tx.users.create({
                        data: {
                            name: "Synthetic Demo Receptionist",
                            email: "nfr8-demo-receptionist@example.invalid",
                            password_hash: receptionistPasswordHash,
                            role: "RECEPTIONIST",
                        },
                    }),
                    tx.users.create({
                        data: {
                            name: "Synthetic Demo Doctor",
                            email: "nfr8-demo-doctor@example.invalid",
                            password_hash: await hashPassword(randomUUID()),
                            role: "DOCTOR",
                        },
                    }),
                ]);
                const doctor = await tx.doctors.create({
                    data: {
                        user_id: doctorUser.id,
                        specialisation_id: specialisation.id,
                        qualification: "MBBS",
                        registration_no: "NFR8-DEMO-DOCTOR",
                        years_experience: 5,
                        consultation_fee_minor: 50000n,
                    },
                });
                await tx.doctor_availability.create({
                    data: {
                        doctor_id: doctor.id,
                        day_of_week: 1,
                        start_time: new Date("1970-01-01T09:00:00.000Z"),
                        end_time: new Date("1970-01-01T17:00:00.000Z"),
                        slot_duration_min: 30,
                        valid_from: nextMonday,
                        valid_to: nextMonday,
                    },
                });
                await tx.patients.createMany({
                    data: Array.from({ length: patientCount }, (_, index) => ({
                        mrn: `${prefix}-${String(index + 1).padStart(5, "0")}`,
                        name: `Synthetic Patient ${String(index + 1).padStart(5, "0")}`,
                        date_of_birth: new Date(
                            Date.UTC(1980 + (index % 30), index % 12, (index % 27) + 1),
                        ),
                        gender: (["FEMALE", "MALE", "OTHER"] as const)[index % 3] ?? "FEMALE",
                        blood_group: (["A_POSITIVE", "O_POSITIVE", "B_POSITIVE"] as const)[
                            index % 3
                        ],
                        phone: `90000${String(index).padStart(5, "0")}`,
                        address: `Synthetic Address ${index + 1}`,
                    })),
                });
                await tx.patients.create({
                    data: {
                        mrn: `${prefix}-UNBOOKED`,
                        name: "Synthetic Patient Without Appointments",
                        date_of_birth: new Date("1990-01-01T00:00:00.000Z"),
                        gender: "OTHER",
                    },
                });
                const seededPatients = await tx.patients.findMany({
                    where: { mrn: { startsWith: prefix } },
                    select: { id: true, mrn: true },
                    orderBy: { mrn: "asc" },
                });
                const bookedPatients = seededPatients.filter(
                    (patient) => !patient.mrn.endsWith("UNBOOKED"),
                );
                if (
                    bookedPatients.length !== patientCount ||
                    seededPatients.length !== patientCount + 1
                ) {
                    throw new Error("Seeded patient lookup returned an incomplete dataset");
                }

                const historicalStart = Date.UTC(2024, 0, 1);
                const historicalAppointments = Array.from(
                    { length: historicalAppointmentCount },
                    (_, index) => {
                        const startsAt = new Date(historicalStart + index * 30 * 60_000);
                        const patient = bookedPatients[index % patientCount];
                        if (!patient)
                            throw new Error("Seeded patient lookup returned an incomplete dataset");
                        return {
                            patient_id: patient.id,
                            doctor_id: doctor.id,
                            booked_by_user_id: receptionist.id,
                            starts_at: startsAt,
                            ends_at: new Date(startsAt.getTime() + 30 * 60_000),
                            reason: "NFR8-DEMO",
                        };
                    },
                );
                const fullyBookedAppointments = Array.from(
                    { length: fullyBookedSlotCount },
                    (_, index) => {
                        const startsAt = new Date(
                            nextMonday.getTime() + (3 * 60 + 30 + index * 30) * 60_000,
                        );
                        const patient = bookedPatients[index];
                        if (!patient)
                            throw new Error("Seeded patient lookup returned an incomplete dataset");
                        return {
                            patient_id: patient.id,
                            doctor_id: doctor.id,
                            booked_by_user_id: receptionist.id,
                            starts_at: startsAt,
                            ends_at: new Date(startsAt.getTime() + 30 * 60_000),
                            reason: "NFR8-DEMO",
                        };
                    },
                );
                await tx.appointments.createMany({
                    data: [...historicalAppointments, ...fullyBookedAppointments],
                });
                const overdueAppointment = await tx.appointments.findFirstOrThrow({
                    where: { reason: "NFR8-DEMO", patient_id: bookedPatients[0]?.id },
                    orderBy: { starts_at: "asc" },
                    select: { id: true, patient_id: true },
                });
                const issuedAt = new Date();
                issuedAt.setUTCDate(issuedAt.getUTCDate() - 45);
                await tx.invoices.create({
                    data: {
                        appointment_id: overdueAppointment.id,
                        patient_id: overdueAppointment.patient_id,
                        number: "NFR8-DEMO-OVERDUE",
                        status: "ISSUED",
                        total_minor: 50000n,
                        issued_at: issuedAt,
                    },
                });
            },
            { timeout: 120_000 },
        );
        console.log(
            `Seeded ${patientCount + 1} synthetic patients, ${historicalAppointmentCount + fullyBookedSlotCount} appointments, and one overdue invoice.`,
        );
    }
} finally {
    await prisma.$disconnect();
}
