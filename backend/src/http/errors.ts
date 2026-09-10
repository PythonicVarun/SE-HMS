import type { ApiErrorResponse } from "@hms/shared";
import type { NextFunction, Request, Response } from "express";

/**
 * An error a route means to show the caller. Anything else reaching the handler
 * below is a bug, and gets a flat 500 with the detail kept in the log.
 */
export class HttpError extends Error {
    constructor(
        readonly status: number,
        readonly code: string,
        message: string,
    ) {
        super(message);
        this.name = new.target.name;
    }
}

export const sendError = (res: Response, status: number, code: string, message: string): void => {
    res.status(status).json({ error: { code, message } } satisfies ApiErrorResponse);
};

/**
 * Mounted last. Express 5 forwards a rejected async handler here on its own, so
 * routes can throw and let this decide the status.
 */
export const errorHandler = (
    error: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
): void => {
    if (error instanceof HttpError) {
        sendError(res, error.status, error.code, error.message);
        return;
    }

    // Never goes to the caller. A stack trace tells them how we are built.
    console.error("Unhandled error on an API route:", error);
    sendError(res, 500, "INTERNAL_ERROR", "Something went wrong on our side");
};
