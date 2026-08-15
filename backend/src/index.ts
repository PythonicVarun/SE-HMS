import "dotenv/config";
import { createApp } from "./app.js";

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

createApp().listen(port, (): void => {
    console.log(`HMS API listening on http://localhost:${port}`);
});
