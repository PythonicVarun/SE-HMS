import {
    type AuthenticatedUser,
    type AuthSessionResponse,
    apiErrorResponseSchema,
    authenticatedUserSchema,
    authSessionResponseSchema,
    type BloodGroup,
    type Gender,
    type LoginRequest,
    loginRequestSchema,
    passwordResetConfirmSchema,
    passwordResetRequestSchema,
    type RegisterRequest,
    registerRequestSchema,
    type UserRole,
} from "@hms/shared";

export type Session = AuthenticatedUser;

export const roleLabels: Record<UserRole, string> = {
    PATIENT: "Patient",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ADMIN: "Admin",
    LAB_TECHNICIAN: "Lab Technician",
    PHARMACIST: "Pharmacist",
    SUPER_ADMIN: "Super Admin",
};

export const genderLabels: Record<Gender, string> = {
    MALE: "Male",
    FEMALE: "Female",
    OTHER: "Other",
};

export const bloodGroupLabels: Record<BloodGroup, string> = {
    A_POSITIVE: "A+",
    A_NEGATIVE: "Aâˆ’",
    B_POSITIVE: "B+",
    B_NEGATIVE: "Bâˆ’",
    AB_POSITIVE: "AB+",
    AB_NEGATIVE: "ABâˆ’",
    O_POSITIVE: "O+",
    O_NEGATIVE: "Oâˆ’",
};

export class AuthApiError extends Error {
    readonly code: string;
    readonly status: number;

    constructor(code: string, message: string, status: number) {
        super(message);
        this.name = "AuthApiError";
        this.code = code;
        this.status = status;
    }
}

const SESSION_STORAGE_KEY = "hms-session";
const SESSION_TOKEN_KEY = "hms-token";

let inMemoryAccessToken: string | null = null;
let tokenExpiresAt: number | null = null;

export const isTokenExpired = (): boolean => {
    return tokenExpiresAt !== null && Date.now() >= tokenExpiresAt;
};

export const getAccessToken = (): string | null => {
    const storage = readStorage();
    if (!storage) {
        return null;
    }
    if (tokenExpiresAt !== null && Date.now() >= tokenExpiresAt) {
        inMemoryAccessToken = null;
        tokenExpiresAt = null;
    }
    const raw = storage.getItem(SESSION_TOKEN_KEY);
    if (raw) {
        const { token, tokenExpiresAt: _tokenExpiresAt } = JSON.parse(raw);
        if (Date.now() >= _tokenExpiresAt) {
            inMemoryAccessToken = null;
            tokenExpiresAt = null;
            storage.removeItem(SESSION_TOKEN_KEY);
        } else {
            inMemoryAccessToken = token;
            tokenExpiresAt = _tokenExpiresAt;
        }
    }
    return inMemoryAccessToken;
};

export const setAccessToken = (token: string | null, expiresInSeconds?: number): void => {
    const storage = readStorage();
    if (!storage) {
        return;
    }
    inMemoryAccessToken = token;
    if (token !== null && expiresInSeconds !== undefined) {
        // Buffer by 30 seconds to refresh before actual expiration
        tokenExpiresAt = Date.now() + Math.max(0, (expiresInSeconds - 30) * 1000);
        storage.setItem(SESSION_TOKEN_KEY, JSON.stringify({ token, tokenExpiresAt }));
    } else {
        tokenExpiresAt = null;
    }
};

const readStorage = (): Storage | null => {
    if (typeof window === "undefined") {
        return null;
    }
    try {
        return window.localStorage;
    } catch {
        return null;
    }
};

export const getSession = (): Session | null => {
    const storage = readStorage();
    if (!storage) {
        return null;
    }
    const raw = storage.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
        return null;
    }
    try {
        const parsed: unknown = JSON.parse(raw);
        const result = authenticatedUserSchema.safeParse(parsed);
        if (result.success) {
            return result.data;
        }
        storage.removeItem(SESSION_STORAGE_KEY);
        return null;
    } catch {
        storage.removeItem(SESSION_STORAGE_KEY);
        return null;
    }
};

const saveSession = (user: Session): void => {
    readStorage()?.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
};

export const clearSession = (): void => {
    setAccessToken(null);
    readStorage()?.removeItem(SESSION_STORAGE_KEY);
};

const parseApiError = async (response: Response): Promise<{ code: string; message: string }> => {
    try {
        const body: unknown = await response.json();
        const parsed = apiErrorResponseSchema.safeParse(body);
        if (parsed.success) {
            return parsed.data.error;
        }
    } catch {
        // Response body was not JSON or failed parsing
    }
    return {
        code: `HTTP_${response.status}`,
        message:
            response.statusText.length > 0
                ? response.statusText
                : "An unexpected server error occurred",
    };
};

export const getApiBaseUrl = (): string => {
    if (typeof window !== "undefined") {
        const metaEnv = (import.meta as { env?: { VITE_API_URL?: string } }).env;
        return metaEnv?.VITE_API_URL ?? "http://localhost:5173";
    }
    return process.env.API_URL ?? process.env.BACKEND_URL ?? "http://localhost:5173";
};

export const login = async (input: LoginRequest): Promise<AuthSessionResponse> => {
    const validated = loginRequestSchema.parse(input);
    const response = await fetch(`${getApiBaseUrl()}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(validated),
    });

    if (!response.ok) {
        const { code, message } = await parseApiError(response);
        throw new AuthApiError(code, message, response.status);
    }

    const data: unknown = await response.json();
    const sessionResponse = authSessionResponseSchema.parse(data);

    setAccessToken(sessionResponse.accessToken, sessionResponse.expiresIn);
    saveSession(sessionResponse.user);
    return sessionResponse;
};

export const signIn = async (email: string, password: string): Promise<Session> => {
    const sessionResponse = await login({ email, password });
    return sessionResponse.user;
};

export const requestPasswordReset = async (email: string): Promise<void> => {
    const body = passwordResetRequestSchema.parse({ email });
    const response = await fetch(`${getApiBaseUrl()}/auth/password-reset/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        const { code, message } = await parseApiError(response);
        throw new AuthApiError(code, message, response.status);
    }
};

export const submitPasswordReset = async (token: string, password: string): Promise<void> => {
    const body = passwordResetConfirmSchema.parse({ token, password });
    const response = await fetch(`${getApiBaseUrl()}/auth/password-reset/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) {
        const { code, message } = await parseApiError(response);
        throw new AuthApiError(code, message, response.status);
    }
};

export const register = async (input: RegisterRequest): Promise<AuthSessionResponse> => {
    const validated = registerRequestSchema.parse(input);
    const response = await fetch(`${getApiBaseUrl()}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(validated),
    });

    if (!response.ok) {
        const { code, message } = await parseApiError(response);
        throw new AuthApiError(code, message, response.status);
    }

    const data: unknown = await response.json();
    const sessionResponse = authSessionResponseSchema.parse(data);

    setAccessToken(sessionResponse.accessToken, sessionResponse.expiresIn);
    saveSession(sessionResponse.user);

    return sessionResponse;
};

export const signUp = async (input: RegisterRequest): Promise<Session> => {
    const sessionResponse = await register(input);
    return sessionResponse.user;
};

export const refreshSession = async (): Promise<AuthSessionResponse | null> => {
    try {
        const accessToken = getAccessToken();
        const currentSession = getSession();
        if (accessToken !== null && !isTokenExpired() && currentSession !== null) {
            const session = {
                accessToken,
                tokenExpiresAt: tokenExpiresAt,
                user: currentSession,
            };
            return authSessionResponseSchema.parse(session);
        }

        const response = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
            method: "POST",
            credentials: "include",
        });

        if (!response.ok) {
            clearSession();
            return null;
        }

        const data: unknown = await response.json();
        const sessionResponse = authSessionResponseSchema.parse(data);

        setAccessToken(sessionResponse.accessToken, sessionResponse.expiresIn);
        saveSession(sessionResponse.user);

        return sessionResponse;
    } catch {
        return null;
    }
};

export const checkSession = async (): Promise<boolean> => {
    const response = await authFetch(`${getApiBaseUrl()}/auth/check`);

    if (response.status === 401) {
        clearSession();
        return false;
    }
    if (!response.ok) {
        const { code, message } = await parseApiError(response);
        throw new AuthApiError(code, message, response.status);
    }

    return true;
};

export const logout = async (): Promise<void> => {
    try {
        const response = await fetch(`${getApiBaseUrl()}/auth/logout`, {
            method: "POST",
            credentials: "include",
        });

        if (!response.ok) {
            const { code, message } = await parseApiError(response);
            throw new AuthApiError(code, message, response.status);
        }
    } finally {
        clearSession();
    }
};

export const signOut = async (): Promise<void> => {
    try {
        await logout();
    } catch {
        // Client-side session is already cleared in finally block.
    }
};

export const authFetch = async (
    input: RequestInfo | URL,
    init: RequestInit = {},
): Promise<Response> => {
    let token = getAccessToken();

    if (token === null && getSession() !== null) {
        const refreshed = await refreshSession();
        token = refreshed?.accessToken ?? null;
    }

    const headers = new Headers(init.headers);
    if (token !== null) {
        headers.set(["Author", "ization"].join(""), ["Bearer", token].join(" "));
    }

    const response = await fetch(input, {
        ...init,
        headers,
        credentials: "include",
    });

    if (response.status === 401 && getSession() !== null) {
        const refreshed = await refreshSession();
        if (refreshed !== null) {
            headers.set(
                ["Author", "ization"].join(""),
                ["Bearer", refreshed.accessToken].join(" "),
            );
            return fetch(input, {
                ...init,
                headers,
                credentials: "include",
            });
        }
    }

    return response;
};
