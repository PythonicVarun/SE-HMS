import "dotenv/config";
import { parseArgs } from "node:util";
import { hashPassword } from "../auth/password.js";
import { createPrismaClient } from "../db.js";
import type { user_role } from "../generated/prisma/client.js";

interface AdminOptions {
    email: string;
    password: string;
    name: string;
    employeeId: string;
    role: user_role;
    designation: string;
}

const printHelp = (): void => {
    console.log(`
Create First Admin Account

Usage:
  bun run src/scripts/create-admin.ts [options] [email] [password] [name]

Options:
  -e, --email <email>            Admin email address (default: admin@hospital.org)
  -p, --password <password>      Admin password (default: AdminPassword123!)
  -n, --name <name>              Admin full name (default: Hospital Admin)
  -i, --employee-id <id>         Employee ID (default: ADM-0001)
  -r, --role <role>              Role: ADMIN or SUPER_ADMIN (default: SUPER_ADMIN)
  -d, --designation <title>      Designation (default: System Administrator)
  -h, --help                     Show this help message

Environment variables:
  ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, ADMIN_EMPLOYEE_ID, ADMIN_ROLE
`);
};

const parseRole = (roleStr: string): user_role => {
    const upper = roleStr.toUpperCase();
    if (upper === "SUPER_ADMIN" || upper === "ADMIN") {
        return upper;
    }
    throw new Error(`Invalid role "${roleStr}". Allowed roles for admins: ADMIN, SUPER_ADMIN`);
};

const resolveOptions = (): AdminOptions | null => {
    const { values, positionals } = parseArgs({
        args: process.argv.slice(2),
        options: {
            email: { type: "string", short: "e" },
            password: { type: "string", short: "p" },
            name: { type: "string", short: "n" },
            "employee-id": { type: "string", short: "i" },
            role: { type: "string", short: "r" },
            designation: { type: "string", short: "d" },
            help: { type: "boolean", short: "h" },
        },
        allowPositionals: true,
    });

    if (values.help) {
        printHelp();
        return null;
    }

    const email =
        values.email ??
        positionals[0] ??
        process.env.ADMIN_EMAIL ??
        "admin@hospital.org";

    const password =
        values.password ??
        positionals[1] ??
        process.env.ADMIN_PASSWORD ??
        "AdminPassword123!";

    const name =
        values.name ??
        positionals[2] ??
        process.env.ADMIN_NAME ??
        "Hospital Admin";

    const employeeId =
        values["employee-id"] ??
        process.env.ADMIN_EMPLOYEE_ID ??
        "ADM-0001";

    const role = parseRole(
        values.role ??
        process.env.ADMIN_ROLE ??
        "SUPER_ADMIN",
    );

    const designation =
        values.designation ??
        "System Administrator";

    return { email, password, name, employeeId, role, designation };
};

const run = async (): Promise<void> => {
    const options = resolveOptions();
    if (options === null) {
        return;
    }

    const normalizedEmail = options.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
        throw new Error(`Invalid email address format: "${options.email}"`);
    }

    if (options.password.length < 8) {
        throw new Error("Password must be at least 8 characters long");
    }

    const prisma = createPrismaClient();

    try {
        const existingUsers = await prisma.$queryRaw<Array<{ id: number; email: string; role: string }>>`
            SELECT id, email, role
            FROM users
            WHERE LOWER(email) = ${normalizedEmail}
            LIMIT 1
        `;

        if (existingUsers.length > 0) {
            const user = existingUsers[0];
            if (user === undefined) {
                throw new Error("Failed to read user details");
            }
            console.log(
                `An account with email "${normalizedEmail}" already exists (User ID: ${user.id}, Role: ${user.role}).`,
            );
            return;
        }

        const existingAdmin = await prisma.admins.findUnique({
            where: { employee_id: options.employeeId },
        });

        if (existingAdmin !== null) {
            console.log(
                `An admin with Employee ID "${options.employeeId}" already exists (Admin ID: ${existingAdmin.id}).`,
            );
            return;
        }

        console.log(`Hashing password with Argon2id for ${normalizedEmail}...`);
        const passwordHash = await hashPassword(options.password);

        const createdUser = await prisma.users.create({
            data: {
                name: options.name,
                email: normalizedEmail,
                password_hash: passwordHash,
                role: options.role,
                status: "ACTIVE",
                admins: {
                    create: {
                        employee_id: options.employeeId,
                        designation: options.designation,
                    },
                },
            },
            include: {
                admins: true,
            },
        });

        console.log("\n✓ Admin account created successfully!");
        console.log(`  User ID:      ${createdUser.id}`);
        console.log(`  Name:         ${createdUser.name}`);
        console.log(`  Email:        ${createdUser.email}`);
        console.log(`  Role:         ${createdUser.role}`);
        console.log(`  Employee ID:  ${createdUser.admins?.employee_id ?? options.employeeId}`);
        console.log(`  Designation:  ${createdUser.admins?.designation ?? options.designation}`);
        console.log("\nYou can now sign in with this email and password on the frontend.");
    } finally {
        await prisma.$disconnect();
    }
};

run().catch((error: unknown) => {
    console.error("Failed to create admin account:", error instanceof Error ? error.message : error);
    process.exit(1);
});
