import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { ProfileDrawer } from "../components/site-header";
import { ThemeToggle } from "../components/theme-toggle";
import { getSession, refreshSession, roleLabels, type Session } from "../lib/auth";
import { formatDateTime, initials } from "../lib/format";
import type { Route } from "./+types/dashboard";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Dashboard | HMS" }, { name: "description", content: "Your HMS overview." }];
}

const roleWelcome: Record<Session["role"], string> = {
    PATIENT: "Your appointments, prescriptions and bills will appear here.",
    DOCTOR: "Today's schedule and patient queue will appear here.",
    RECEPTIONIST: "Front-desk check-in and booking tools will appear here.",
    ADMIN: "Department and staff administration tools will appear here.",
    LAB_TECHNICIAN: "Lab orders and test results will appear here.",
    PHARMACIST: "Prescriptions and medicine inventory will appear here.",
    SUPER_ADMIN: "System settings and access administration will appear here.",
};

export default function Dashboard() {
    const navigate = useNavigate();
    const [session, setSession] = useState<Session | null | "loading">("loading");
    const [isProfileOpen, setIsProfileOpen] = useState(false);

    useEffect(() => {
        const current = getSession();
        if (!current) {
            navigate("/login", { replace: true });
            return;
        }
        setSession(current);

        void refreshSession().then((refreshed) => {
            if (!refreshed && !getSession()) {
                navigate("/login", { replace: true });
            } else if (refreshed) {
                setSession(refreshed.user);
            }
        });
    }, [navigate]);

    if (session === "loading" || session === null) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-canvas">
                <div className="size-8 animate-pulse rounded-full bg-line" aria-hidden="true" />
            </div>
        );
    }

    return (
        <div className="flex min-h-screen flex-col bg-canvas text-fg">
            <header className="sticky top-0 z-20 h-14 border-b border-line bg-surface/90 backdrop-blur-sm">
                <div className="mx-auto flex h-full w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                    <Link to="/dashboard" className="text-sm font-semibold tracking-tight text-fg">
                        HMS
                    </Link>
                    <div className="flex items-center gap-3">
                        <ThemeToggle />
                        <button
                            type="button"
                            onClick={() => setIsProfileOpen(true)}
                            className="inline-flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg transition-colors hover:bg-primary hover:text-primary-fg"
                            aria-label="Open profile menu"
                            aria-expanded={isProfileOpen}
                        >
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.75"
                                className="size-5"
                                aria-hidden="true"
                            >
                                <circle cx="12" cy="8" r="3.25" />
                                <path d="M5 20a7 7 0 0 1 14 0" strokeLinecap="round" />
                            </svg>
                        </button>
                    </div>
                </div>
            </header>
            {isProfileOpen && <ProfileDrawer onClose={() => setIsProfileOpen(false)} />}

            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
                <div className="flex items-center gap-4">
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-medium text-primary-soft-fg">
                        {initials(session.name)}
                    </span>
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight text-fg">
                            Welcome back, {session.name.split(" ")[0]}
                        </h1>
                        <p className="text-sm text-fg-muted">
                            Signed in as {roleLabels[session.role]} · session active, started{" "}
                            {formatDateTime(new Date())}
                        </p>
                    </div>
                </div>

                <div className="mt-8 rounded-xl border border-line bg-surface p-8 text-center shadow-xs">
                    <p className="text-sm font-medium text-fg">Session active</p>
                    <p className="mx-auto mt-2 max-w-md text-sm text-fg-muted">
                        {roleWelcome[session.role]} The role-specific screens haven't been built yet
                        - this page confirms sign-in is working.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-3">
                        <Link
                            to="/patients"
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                        >
                            Open patient directory
                        </Link>
                        <Link
                            to="/doctors"
                            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover"
                        >
                            Browse the doctor directory
                        </Link>
                        {(session.role === "ADMIN" || session.role === "SUPER_ADMIN") && (
                            <Link
                                to="/admin/doctors"
                                className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                            >
                                Manage doctors
                            </Link>
                        )}
                    </div>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
