import type { UserRole } from "@hms/shared";
import { createClient } from "redis";
import type { user_status } from "../generated/prisma/client.js";

const CACHE_TTL_SECONDS = 30;

export interface CachedUser {
    role: UserRole;
    status: user_status;
    name?: string;
    email?: string;
}

const client = createClient({
    url: process.env.REDIS_URL ?? "redis://localhost:6379",
    disableOfflineQueue: true,
    socket: {
        reconnectStrategy: false,
    },
});
client.on("error", (error: Error): void => {
    console.warn("Redis user cache unavailable:", error.message);
});

export const connectUserCache = async (): Promise<void> => {
    try {
        await client.connect();
    } catch (error) {
        console.warn("Redis user cache unavailable:", error);
    }
};

export const getCachedUser = async (userId: number): Promise<CachedUser | undefined> => {
    try {
        const raw = await client.get(`auth:user:${userId}`);
        if (raw === null) return undefined;

        const value: unknown = JSON.parse(raw);
        if (typeof value === "object" && value !== null && "role" in value && "status" in value) {
            return value as CachedUser;
        }
    } catch (error) {
        console.warn("Failed to read Redis user cache:", error);
    }
    return undefined;
};

export const setCachedUser = async (userId: number, user: CachedUser): Promise<void> => {
    try {
        await client.set(`auth:user:${userId}`, JSON.stringify(user), { EX: CACHE_TTL_SECONDS });
    } catch (error) {
        console.warn("Failed to write Redis user cache:", error);
    }
};

export const invalidateCachedUser = async (userId: number): Promise<void> => {
    try {
        await client.del(`auth:user:${userId}`);
    } catch (error) {
        console.warn("Failed to invalidate Redis user cache:", error);
    }
};
