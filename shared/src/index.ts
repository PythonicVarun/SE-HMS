/**
 * Contracts shared by the API and the client.
 */
import { z } from "zod";

export const helloResponseSchema = z.object({
    service: z.literal("hms-api"),
    message: z.string().min(1),
});

export type HelloResponse = z.infer<typeof helloResponseSchema>;

export const healthResponseSchema = z.object({
    status: z.literal("ok"),
    uptime: z.number().nonnegative(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
