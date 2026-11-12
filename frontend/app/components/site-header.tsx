import { useEffect, useState } from "react";
import { Link, NavLink, useNavigate } from "react-router";
import { getSession, roleLabels, type Session, signOut } from "../lib/auth";
import { fetchUnreadNotificationCount, NOTIFICATIONS_CHANGED_EVENT } from "../lib/notifications";
import { ThemeToggle } from "./theme-toggle";

function Mark() {
    return (
        <span
            className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-fg shadow-xs"
            aria-hidden="true"
        >
            <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="size-5"
            >
                <title>HMS medical cross</title>
                <path d="M12 4v16M4 12h16" strokeLinecap="round" />
                <path d="M7 7h10v10H7z" opacity="0.35" />
            </svg>
        </span>
    );
}

const navLinks = [
    ["Doctors", "/doctors"],
    ["About", "/about"],
    ["Contact", "/contact"],
] as const;

const patientLinks = [
    ["My appointments", "appointments"],
    ["Prescriptions", "prescriptions"],
    ["Bills", "bills"],
    ["Medical records", "records"],
    ["Lab reports", "lab-reports"],
] as const;

const adminLinks = [
    ["Dashboard", "/dashboard"],
    ["Appointments", "/dashboard#appointments"],
    ["Patients", "/patients"],
    ["Billing", "/billing"],
    ["Doctors", "/admin/doctors"],
    ["Lab test catalogue", "/admin/lab-tests"],
    ["Lab work queue", "/admin/lab-orders"],
    ["Audit log", "/admin/audit-logs"],
    ["Staff / Users", "/admin/users"],
    ["Beds / Rooms", "/wards"],
] as const;

const roleLinks: Partial<Record<Session["role"], readonly (readonly [string, string])[]>> = {
    DOCTOR: [["Consultations", "/consultations"]],
    RECEPTIONIST: [
        ["Book appointment", "/book-appointment"],
        ["Patients", "/patients"],
        ["Billing", "/billing"],
        ["Beds / Rooms", "/wards"],
    ],
    LAB_TECHNICIAN: [["Lab orders", "/admin/lab-orders"]],
};

function ProfileIcon() {
    return (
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
    );
}

function NotificationIcon() {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="size-5"
            aria-hidden="true"
        >
            <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z" />
            <path d="M10 21h4" strokeLinecap="round" />
        </svg>
    );
}

function CloseIcon() {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="size-5"
            aria-hidden="true"
        >
            <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
        </svg>
    );
}

export function ProfileDrawer({ onClose }: { onClose: () => void }) {
    const navigate = useNavigate();
    const [session, setSession] = useState<ReturnType<typeof getSession>>(null);

    useEffect(() => {
        setSession(getSession());
    }, []);

    const handleSignOut = async (): Promise<void> => {
        setSession(null);
        await signOut();
        onClose();
        navigate("/", { replace: true });
    };

    return (
        <>
            <button
                type="button"
                className="fixed inset-0 z-30 cursor-default bg-overlay"
                onClick={onClose}
                aria-label="Close profile menu"
            />
            <aside
                className="fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-line bg-surface shadow-xl"
                aria-label="Profile menu"
            >
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                    <div>
                        <p className="text-xs font-medium uppercase tracking-wider text-fg-subtle">
                            {session ? roleLabels[session.role] : "Profile"} portal
                        </p>
                        <h2 className="mt-1 text-lg font-semibold tracking-tight text-fg">
                            {session?.name ?? "My profile"}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex size-9 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                        aria-label="Close profile menu"
                    >
                        <CloseIcon />
                    </button>
                </div>

                <nav className="flex-1 overflow-y-auto p-3" aria-label="Account navigation">
                    {session?.role === "ADMIN" || session?.role === "SUPER_ADMIN" ? (
                        adminLinks.map(([label, href]) => (
                            <Link
                                key={label}
                                to={href}
                                onClick={onClose}
                                className="flex items-center rounded-lg px-3 py-3 text-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                            >
                                {label}
                            </Link>
                        ))
                    ) : (
                        <>
                            <Link
                                to="/dashboard"
                                onClick={onClose}
                                className="mb-2 flex items-center gap-3 rounded-lg bg-primary-soft px-3 py-3 text-sm font-medium text-primary-soft-fg"
                            >
                                <ProfileIcon />
                                Profile overview
                            </Link>
                            {(session?.role === "PATIENT"
                                ? patientLinks.map(
                                      ([label, section]) =>
                                          [label, `/dashboard#${section}`] as const,
                                  )
                                : (roleLinks[session?.role ?? "PATIENT"] ?? [])
                            ).map(([label, href]) => (
                                <Link
                                    key={href}
                                    to={href}
                                    onClick={onClose}
                                    className="flex items-center rounded-lg px-3 py-3 text-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                                >
                                    {label}
                                </Link>
                            ))}
                        </>
                    )}
                </nav>

                <div className="border-t border-line p-4">
                    {session ? (
                        <button
                            type="button"
                            onClick={handleSignOut}
                            className="w-full rounded-lg border border-line-strong px-3 py-2.5 text-sm font-medium text-fg transition-colors hover:bg-surface-hover"
                        >
                            Sign out
                        </button>
                    ) : (
                        <Link
                            to="/login"
                            onClick={onClose}
                            className="flex w-full items-center justify-center rounded-lg bg-primary px-3 py-2.5 text-sm font-medium text-primary-fg transition-colors hover:bg-primary-hover"
                        >
                            Sign in
                        </Link>
                    )}
                </div>
            </aside>
        </>
    );
}

/**
 * Top bar for every public page that is not the hero-styled home page. Matches DESIGN.md
 * section 9's navigation spec: `h-14 border-b border-line bg-surface px-4`, sticky.
 */
export function SiteHeader() {
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [session, setSession] = useState<Session | null>(null);
    const [unreadCount, setUnreadCount] = useState<number | null>(null);

    useEffect(() => {
        const currentSession = getSession();
        setSession(currentSession);
        if (currentSession === null) {
            return;
        }

        let active = true;
        const refreshUnreadCount = async (): Promise<void> => {
            try {
                const count = await fetchUnreadNotificationCount();
                if (active) {
                    setUnreadCount(count);
                }
            } catch (caught: unknown) {
                if (active) {
                    console.error("Unable to refresh notification count", caught);
                }
            }
        };

        void refreshUnreadCount();
        const handleNotificationsChanged = (): void => {
            void refreshUnreadCount();
        };
        const handleVisibilityChange = (): void => {
            if (document.visibilityState === "visible") {
                void refreshUnreadCount();
            }
        };
        window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, handleNotificationsChanged);
        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            active = false;
            window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, handleNotificationsChanged);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
        };
    }, []);

    return (
        <>
            <header className="sticky top-0 z-20 h-14 border-b border-line bg-surface/90 backdrop-blur-sm">
                <div className="mx-auto flex h-full w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                    <Link
                        to="/dashboard"
                        className="flex shrink-0 items-center gap-2.5 text-fg"
                        aria-label="HMS home"
                    >
                        <Mark />
                        <span className="hidden text-base font-semibold tracking-tight sm:inline">
                            HMS
                        </span>
                    </Link>
                    <nav
                        className="flex items-center gap-0 overflow-x-auto sm:gap-1"
                        aria-label="Main navigation"
                    >
                        {navLinks.map(([label, href]) => (
                            <NavLink
                                key={href}
                                to={href}
                                className={({ isActive }) =>
                                    `whitespace-nowrap rounded-lg px-1.5 py-2 text-sm transition-colors hover:bg-surface-hover hover:text-fg sm:px-3 ${
                                        isActive
                                            ? "bg-primary-soft font-medium text-primary-soft-fg"
                                            : "text-fg-muted"
                                    }`
                                }
                            >
                                {label}
                            </NavLink>
                        ))}
                    </nav>
                    <div className="flex shrink-0 items-center gap-2">
                        <ThemeToggle />
                        {session !== null && (
                            <Link
                                to="/notifications"
                                className="relative inline-flex size-9 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                                aria-label={
                                    unreadCount === null
                                        ? "Notifications"
                                        : `Notifications, ${unreadCount} unread`
                                }
                            >
                                <NotificationIcon />
                                {unreadCount !== null && unreadCount > 0 && (
                                    <span
                                        className="absolute -right-1 -top-1 min-w-5 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-5 text-danger-fg"
                                        aria-hidden="true"
                                    >
                                        {unreadCount > 99 ? "99+" : unreadCount}
                                    </span>
                                )}
                            </Link>
                        )}
                        <button
                            type="button"
                            onClick={() => setIsProfileOpen(true)}
                            className="inline-flex size-9 items-center justify-center rounded-full bg-primary-soft text-primary-soft-fg transition-colors hover:bg-primary hover:text-primary-fg"
                            aria-label="Open profile menu"
                            aria-expanded={isProfileOpen}
                        >
                            <ProfileIcon />
                        </button>
                    </div>
                </div>
            </header>
            {isProfileOpen && <ProfileDrawer onClose={() => setIsProfileOpen(false)} />}
        </>
    );
}
