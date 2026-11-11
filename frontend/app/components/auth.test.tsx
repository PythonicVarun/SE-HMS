// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterEach, describe, expect, test } from "bun:test";
import type { AuthenticatedUser } from "@hms/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import {
    authFetch,
    clearSession,
    getSession,
    isTokenExpired,
    logout,
    setAccessToken,
    signIn,
    signOut,
} from "../lib/auth";
import { AuthForm, type AuthFormState, authDestination, validateAuthForm } from "./auth-form";

class MemoryStorage implements Storage {
    private readonly values = new Map<string, string>();

    get length(): number {
        return this.values.size;
    }

    clear(): void {
        this.values.clear();
    }

    getItem(key: string): string | null {
        return this.values.get(key) ?? null;
    }

    key(index: number): string | null {
        return [...this.values.keys()][index] ?? null;
    }

    removeItem(key: string): void {
        this.values.delete(key);
    }

    setItem(key: string, value: string): void {
        this.values.set(key, value);
    }
}

const storage = new MemoryStorage();
const user = (role: AuthenticatedUser["role"]): AuthenticatedUser => ({
    id: 1,
    name: `${role} User`,
    email: `${role.toLowerCase()}@example.test`,
    role,
});

const sessionResponse = (role: AuthenticatedUser["role"]) =>
    JSON.stringify({ accessToken: `${role}-token`, expiresIn: 900, user: user(role) });

const setBrowser = (): void => {
    Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { localStorage: storage },
    });
};

const emptyLogin: AuthFormState = {
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    dateOfBirth: "",
    gender: "",
    bloodGroup: "",
    phone: "",
    address: "",
    emergencyContact: "",
    allergies: "",
    chronicConditions: "",
};

afterEach(() => {
    storage.clear();
    clearSession();
    delete (globalThis as { window?: unknown }).window;
});

describe("authentication form", () => {
    test("renders the sign-in form", () => {
        const html = renderToStaticMarkup(
            <StaticRouter location="/login">
                <AuthForm mode="sign-in" />
            </StaticRouter>,
        );

        expect(html).toContain("Sign in");
        expect(html).toContain('type="email"');
        expect(html).toContain('type="password"');
    });

    test("rejects empty login fields", () => {
        const errors = validateAuthForm(emptyLogin, "sign-in");

        expect(errors.email).toBe("Enter a valid email address.");
        expect(errors.password).toBe("Enter your password.");
    });

    test("rejects invalid email and accepts no password shortcut", () => {
        const errors = validateAuthForm(
            { ...emptyLogin, email: "not-an-email", password: "wrong" },
            "sign-in",
        );

        expect(errors.email).toBe("Enter a valid email address.");
        expect(errors.password).toBeUndefined();
    });

    test("uses a safe requested redirect and defaults to the dashboard", () => {
        expect(authDestination(new URLSearchParams("redirect=%2Fpatients"))).toBe("/patients");
        expect(authDestination(new URLSearchParams("redirect=%2F%2Fevil.test"))).toBe("/dashboard");
        expect(authDestination(new URLSearchParams())).toBe("/dashboard");
    });
});

describe("authentication API integration", () => {
    test("logs in successfully and stores the role session", async () => {
        setBrowser();
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async () => new Response(sessionResponse("DOCTOR"));

        try {
            const result = await signIn("DOCTOR@example.test", "valid-password");
            expect(result.role).toBe("DOCTOR");
            expect(getSession()?.role).toBe("DOCTOR");
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("surfaces invalid credentials without storing a session", async () => {
        setBrowser();
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async () =>
            new Response(
                JSON.stringify({
                    error: { code: "INVALID_CREDENTIALS", message: "Invalid credentials" },
                }),
                { status: 401, headers: { "content-type": "application/json" } },
            );

        try {
            await expect(signIn("unknown@example.test", "wrong-password")).rejects.toMatchObject({
                code: "INVALID_CREDENTIALS",
                status: 401,
            });
            expect(getSession()).toBeNull();
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("logout revokes the API session and clears browser state", async () => {
        setBrowser();
        storage.setItem("hms-session", JSON.stringify(user("PATIENT")));
        setAccessToken("patient-token", 900);
        const originalFetch = globalThis.fetch;
        let calls = 0;
        globalThis.fetch = async () => {
            calls += 1;
            return new Response(null, { status: 204 });
        };

        try {
            await logout();
            expect(calls).toBe(1);
            expect(getSession()).toBeNull();
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("signOut clears local state even when logout fails", async () => {
        setBrowser();
        storage.setItem("hms-session", JSON.stringify(user("PATIENT")));
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async () => new Response(null, { status: 503 });

        try {
            await signOut();
            expect(getSession()).toBeNull();
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("refreshes an expired token and retries the protected request", async () => {
        setBrowser();
        storage.setItem("hms-session", JSON.stringify(user("PATIENT")));
        setAccessToken("expired-token", 1);
        const originalFetch = globalThis.fetch;
        const requests: Request[] = [];
        globalThis.fetch = async (input, init) => {
            const request = new Request(new URL(input.toString(), "http://localhost:5173"), init);
            requests.push(request);
            if (request.url.includes("/auth/refresh")) {
                return new Response(sessionResponse("PATIENT"));
            }
            return new Response("ok", { status: 200 });
        };

        try {
            const response = await authFetch("http://localhost:5173/api/protected");
            expect(response.status).toBe(200);
            expect(requests[0]?.url).toContain("/auth/refresh");
            expect(requests[1]?.headers.get("Authorization")).toBe(
                ["Bearer", "PATIENT-token"].join(" "),
            );
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("clears the session when refresh fails after expiry", async () => {
        setBrowser();
        storage.setItem("hms-session", JSON.stringify(user("PATIENT")));
        setAccessToken("expired-token", 1);
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async () => new Response(null, { status: 401 });

        try {
            const response = await authFetch("http://localhost:5173/api/protected");
            expect(response.status).toBe(401);
            expect(getSession()).toBeNull();
        } finally {
            globalThis.fetch = originalFetch;
        }
    });

    test("does not claim a session for an expired token", () => {
        setBrowser();
        setAccessToken("expired-token", 1);

        expect(isTokenExpired()).toBe(true);
    });

    test("preserves forbidden API responses for role-restricted records", async () => {
        setBrowser();
        setAccessToken("doctor-token", 900);
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async () =>
            new Response(
                JSON.stringify({ error: { code: "FORBIDDEN", message: "Access denied" } }),
                { status: 403, headers: { "content-type": "application/json" } },
            );

        try {
            const response = await authFetch("/api/consultations/99");
            expect(response.status).toBe(403);
        } finally {
            globalThis.fetch = originalFetch;
        }
    });
});
