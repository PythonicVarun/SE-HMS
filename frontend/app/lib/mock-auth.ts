// Fake authentication. There is no auth endpoint yet (README: "Phase 2, frontend scaffolded"),
// so sign-in here checks against a fixed list of four demo accounts and keeps the session in
// localStorage. Nothing here hashes a password or should
// be mistaken for the real thing — it exists so the role-based screens have something to sign
// into while the backend catches up. Swap this module out wholesale once `POST /auth/login`
// exists; nothing outside it should know the session is fake.

export type UserRole = "PATIENT" | "DOCTOR" | "RECEPTIONIST" | "ADMIN";

export type DemoAccount = {
    name: string;
    email: string;
    password: string;
    role: UserRole;
};

export type Session = {
    name: string;
    email: string;
    role: UserRole;
};

const SESSION_STORAGE_KEY = "hms-demo-session";

export const roleLabels: Record<UserRole, string> = {
    PATIENT: "Patient",
    DOCTOR: "Doctor",
    RECEPTIONIST: "Receptionist",
    ADMIN: "Admin",
};

/** One synthetic account per role. The password is the role name, lower-cased, for demo ease. */
export const demoAccounts: DemoAccount[] = [
    { name: "Anita Desai", email: "patient@hms.demo", password: "patient", role: "PATIENT" },
    { name: "Dr. Meera Shah", email: "doctor@hms.demo", password: "doctor", role: "DOCTOR" },
    {
        name: "Rahul Kapoor",
        email: "reception@hms.demo",
        password: "receptionist",
        role: "RECEPTIONIST",
    },
    { name: "Sunita Rao", email: "admin@hms.demo", password: "admin", role: "ADMIN" },
];

function readStorage(): Storage | null {
    try {
        return window.localStorage;
    } catch (error) {
        console.warn("localStorage is not available, the demo session will not persist", error);
        return null;
    }
}

export function signIn(email: string, password: string): Session | null {
    const account = demoAccounts.find(
        (candidate) =>
            candidate.email.toLowerCase() === email.trim().toLowerCase() &&
            candidate.password === password,
    );
    if (!account) {
        return null;
    }
    const session: Session = { name: account.name, email: account.email, role: account.role };
    readStorage()?.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    return session;
}

export function getSession(): Session | null {
    const raw = readStorage()?.getItem(SESSION_STORAGE_KEY);
    if (!raw) {
        return null;
    }
    try {
        return JSON.parse(raw) as Session;
    } catch (error) {
        console.warn("Stored demo session was not valid JSON, clearing it", error);
        readStorage()?.removeItem(SESSION_STORAGE_KEY);
        return null;
    }
}

export function signOut(): void {
    readStorage()?.removeItem(SESSION_STORAGE_KEY);
}
