import type { HealthResponse, HelloResponse } from "@hms/shared";
import express, { type Express, type Request, type Response } from "express";

/**
 * Builds the Express application without starting a server.
 */
export const createApp = (): Express => {
    const app = express();

    app.use(express.json());

    app.get("/", (_req: Request, res: Response): void => {
        res.json({
            service: "hms-api",
            message: "Hello from the HMS API",
        } satisfies HelloResponse);
    });

    app.get("/health", (_req: Request, res: Response): void => {
        res.json({ status: "ok", uptime: process.uptime() } satisfies HealthResponse);
    });

    return app;
};
