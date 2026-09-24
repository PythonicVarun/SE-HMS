import "@dotenvx/dotenvx/config";
import path from "node:path";
import { defineConfig, env } from "prisma/config";

/**
 * Prisma CLI configuration. The runtime client gets it through the adapter in src/db.ts.
 */
export default defineConfig({
    schema: path.join("prisma", "schema.prisma"),
    migrations: {
        path: path.join("prisma", "migrations"),
    },
    datasource: {
        url: env("DATABASE_URL"),
    },
});
