import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "../src/auth/password.js";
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
            }
        },
        { maxWait: 10_000, timeout: 60_000 },
    );
    console.log("Synthetic Playwright role accounts are ready.");
} finally {
    await prisma.$disconnect();
}
