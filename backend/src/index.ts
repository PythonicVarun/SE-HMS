import "@dotenvx/dotenvx/config";
import { createApp } from "./app.js";
import { loadAuthConfig } from "./auth/config.js";
import { connectUserCache } from "./auth/user-cache.js";
import { createPrismaClient } from "./db.js";

const DEFAULT_PORT = 4000;

const parsePort = (value: string | undefined): number => {
    if (value === undefined) {
        return DEFAULT_PORT;
    }

    const port = Number(value);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`PORT must be an integer between 1 and 65535, got "${value}"`);
    }

    return port;
};

const port = parsePort(process.env.PORT);

// Both read the environment and throw if it is not there, so a missing secret or
// database URL stops the process here rather than on somebody's first login.
const app = createApp({ prisma: createPrismaClient(), authConfig: loadAuthConfig() });
void connectUserCache();

app.listen(port, (): void => {
    console.log(`HMS API listening on http://localhost:${port}`);
});
