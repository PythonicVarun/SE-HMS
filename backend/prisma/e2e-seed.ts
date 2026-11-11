import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password.js";
import { hashRefreshToken } from "../src/auth/tokens.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

const roles = [
    "PATIENT",
    "DOCTOR",
    "RECEPTIONIST",
    "ADMIN",
    "SUPER_ADMIN",
    "LAB_TECHNICIAN",
    "PHARMACIST",
] as const;
const password = "PlaywrightTest2026!";

if (process.env.DATABASE_URL === undefined || process.env.DATABASE_URL.startsWith("encrypted:")) {
    await import("@dotenvx/dotenvx/config");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required to seed Playwright accounts");
const parsedDatabaseUrl = new URL(databaseUrl);
const databaseName = parsedDatabaseUrl.pathname.slice(1);
if (
    !/(test|demo)/i.test(databaseName) &&
    !["localhost", "127.0.0.1", "::1"].includes(parsedDatabaseUrl.hostname) &&
    process.env.HMS_E2E_ALLOW_REMOTE_TEST_DATABASE !== "1"
) {
    throw new Error("Refusing to seed Playwright accounts outside a local test database");
}

const prisma = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });

try {
    const passwordHash = await hashPassword(password);
    await prisma.$transaction(
        async (tx) => {
            const department = await tx.departments.upsert({
                where: { name: "Playwright Test Department" },
                update: {},
                create: { name: "Playwright Test Department", description: "Synthetic test data" },
            });
            const specialisation = await tx.specialisations.upsert({
                where: { name: "Playwright Test Medicine" },
                update: { department_id: department.id },
                create: { name: "Playwright Test Medicine", department_id: department.id },
            });
            await tx.patients.upsert({
                where: { mrn: "E2E-PLAYWRIGHT-OTHER" },
                update: { name: "Synthetic E2E OTHER PATIENT" },
                create: {
                    mrn: "E2E-PLAYWRIGHT-OTHER",
                    name: "Synthetic E2E OTHER PATIENT",
                    date_of_birth: new Date("1992-01-01T00:00:00.000Z"),
                    gender: "OTHER",
                    phone: "5550100101",
                },
            });
            await tx.lab_tests.upsert({
                where: { code: "E2E-PLAYWRIGHT-CBC" },
                update: { name: "E2E Complete Blood Count", sample_type: "Blood" },
                create: {
                    code: "E2E-PLAYWRIGHT-CBC",
                    name: "E2E Complete Blood Count",
                    sample_type: "Blood",
                    price_minor: 12000n,
                    reference_range: "4-10",
                },
            });
            await tx.appointments.deleteMany({
                where: {
                    reason: { startsWith: "E2E-PLAYWRIGHT booking" },
                    consultations: { is: null },
                    invoices: { is: null },
                },
            });

            for (const role of roles) {
                const name = `Synthetic E2E ${role}`;
                const email = `hms-e2e-${role.toLowerCase()}@example.invalid`;
                const existing = await tx.users.findFirst({
                    where: { email: { equals: email, mode: "insensitive" } },
                });
                if (existing && (existing.name !== name || existing.role !== role)) {
                    throw new Error(`Refusing to modify unrelated account ${email}`);
                }
                const user = existing
                    ? await tx.users.update({
                          where: { id: existing.id },
                          data: {
                              password_hash: passwordHash,
                              status: "ACTIVE",
                              failed_login_attempts: 0,
                              locked_until: null,
                          },
                      })
                    : await tx.users.create({
                          data: { name, email, password_hash: passwordHash, role },
                      });

                if (
                    role === "PATIENT" &&
                    !(await tx.patients.findUnique({ where: { user_id: user.id } }))
                ) {
                    await tx.patients.create({
                        data: {
                            user_id: user.id,
                            mrn: "E2E-PLAYWRIGHT-PATIENT",
                            name,
                            date_of_birth: new Date("1990-01-01T00:00:00.000Z"),
                            gender: "OTHER",
                            phone: "5550100100",
                        },
                    });
                }
                if (
                    role === "DOCTOR" &&
                    !(await tx.doctors.findUnique({ where: { user_id: user.id } }))
                ) {
                    await tx.doctors.create({
                        data: {
                            user_id: user.id,
                            specialisation_id: specialisation.id,
                            qualification: "MBBS",
                            registration_no: "E2E-PLAYWRIGHT-DOCTOR",
                            years_experience: 5,
                            consultation_fee_minor: 50000n,
                        },
                    });
                }
                if (role === "DOCTOR") {
                    const doctor = await tx.doctors.findUniqueOrThrow({
                        where: { user_id: user.id },
                        select: { id: true },
                    });
                    const availability = await tx.doctor_availability.findMany({
                        where: { doctor_id: doctor.id },
                        select: { day_of_week: true },
                    });
                    const hospitalToday = new Intl.DateTimeFormat("en-CA", {
                        timeZone: "Asia/Kolkata",
                    }).format(new Date());
                    const validFrom = new Date(`${hospitalToday}T00:00:00.000Z`);
                    validFrom.setUTCDate(validFrom.getUTCDate() + 2);
                    await tx.doctor_availability.updateMany({
                        where: { doctor_id: doctor.id },
                        data: {
                            start_time: new Date("1970-01-01T09:00:00.000Z"),
                            end_time: new Date("1970-01-01T17:00:00.000Z"),
                            slot_duration_min: 30,
                            valid_from: validFrom,
                            valid_to: null,
                        },
                    });
                    const availableDays = new Set(
                        availability.map(({ day_of_week }) => day_of_week),
                    );
                    const weekdays = [1, 2, 3, 4, 5, 6, 7].filter((day) => !availableDays.has(day));
                    if (weekdays.length > 0) {
                        await tx.doctor_availability.createMany({
                            data: weekdays.map((day_of_week) => ({
                                doctor_id: doctor.id,
                                day_of_week,
                                start_time: new Date("1970-01-01T09:00:00.000Z"),
                                end_time: new Date("1970-01-01T17:00:00.000Z"),
                                slot_duration_min: 30,
                                valid_from: validFrom,
                            })),
                        });
                    }
                }
            }
            const pharmacist = await tx.users.findFirstOrThrow({
                where: {
                    email: { equals: "hms-e2e-pharmacist@example.invalid", mode: "insensitive" },
                },
                select: { id: true },
            });
            const activeResetToken = "e2e-playwright-active-reset-token";
            const expiredResetToken = "e2e-playwright-expired-reset-token";
            await tx.password_reset_tokens.deleteMany({
                where: {
                    token_hash: {
                        in: [
                            hashRefreshToken(activeResetToken),
                            hashRefreshToken(expiredResetToken),
                        ],
                    },
                },
            });
            await tx.password_reset_tokens.createMany({
                data: [
                    {
                        user_id: pharmacist.id,
                        token_hash: hashRefreshToken(activeResetToken),
                        expires_at: new Date(Date.now() + 15 * 60_000),
                    },
                    {
                        user_id: pharmacist.id,
                        token_hash: hashRefreshToken(expiredResetToken),
                        created_at: new Date(Date.now() - 120_000),
                        expires_at: new Date(Date.now() - 60_000),
                    },
                ],
            });
        },
        { maxWait: 10_000, timeout: 60_000 },
    );
    console.log("Synthetic Playwright role accounts are ready.");
} finally {
    await prisma.$disconnect();
}
