import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.js";

const requireDatabaseUrl = (): string => {
    const url = process.env.DATABASE_URL;
    if (url === undefined || url.length === 0) {
        throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
    }
    return url;
};

/**
 * Prisma 7 takes the connection through a driver adapter rather than reading
 * the URL out of schema.prisma. Swap PrismaPg for the SQLite adapter when the
 * test run needs it.
 */
export const createPrismaClient = (): PrismaClient =>
    new PrismaClient({ adapter: new PrismaPg(requireDatabaseUrl()) });
