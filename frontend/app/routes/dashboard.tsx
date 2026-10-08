
import type { PatientProfileResponse } from "@hms/shared";
import { type JSX, type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { ProfileDrawer } from "../components/site-header";
import { ThemeToggle } from "../components/theme-toggle";
import { getSession, refreshSession, roleLabels, type Session } from "../lib/auth";
import { formatDate, formatDateTime, formatMinorCurrencyString, initials } from "../lib/format";
import { fetchPatientProfile } from "../lib/patients";
import type { Route } from "./+types/dashboard";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Dashboard | HMS" }, { name: "description", content: "Your HMS overview." }];
}

interface DashboardSectionProps {
    title: string;
    children: ReactNode;
}

function DashboardSection({ title, children }: DashboardSectionProps): JSX.Element {
    return (
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
            <h2 className="text-base font-semibold text-fg">{title}</h2>
            <div className="mt-4">{children}</div>
        </section>
    );
}

function EmptyState({ children }: { children: ReactNode }): JSX.Element {
    return <p className="text-sm text-fg-muted">{children}</p>;
}

function LoadingState(): JSX.Element {
    return (
        <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading dashboard">
            <span className="sr-only">Loading dashboard data</span>
            {["appointments", "prescriptions", "labs", "billing"].map((section) => (
                <div key={section} className="h-36 animate-pulse rounded-xl bg-line" />
            ))}
        </div>
    );
}

const isUpcomingAppointment = (
    appointment: PatientProfileResponse["appointments"][number],
): boolean =>
    new Date(appointment.starts_at).getTime() >= Date.now() &&
    !["CANCELLED", "NO_SHOW", "COMPLETED"].includes(appointment.status);

const isPendingLabReport = (report: PatientProfileResponse["lab_reports"][number]): boolean =>
    ["ORDERED", "SAMPLE_COLLECTED"].includes(report.status);

const outstandingBalance = (profile: PatientProfileResponse): bigint =>
    profile.invoices
        .filter((invoice) => ["ISSUED", "PARTIALLY_PAID"].includes(invoice.status))
        .reduce(
            (balance, invoice) =>
                balance +
                BigInt(invoice.total_minor) -
                invoice.payments.reduce((paid, payment) => paid + BigInt(payment.amount_minor), 0n),
            0n,
        );

function PatientDashboard({ profile }: { profile: PatientProfileResponse | null }): JSX.Element {
    if (profile === null) {
        return <LoadingState />;
    }

    const upcomingAppointments = profile.appointments
        .filter(isUpcomingAppointment)
        .sort((left, right) => left.starts_at.localeCompare(right.starts_at));
    const recentPrescriptions: string[] = [];
    const pendingReports = profile.lab_reports.filter(isPendingLabReport);
    const balance = outstandingBalance(profile);

    return (
        <div className="grid gap-4 md:grid-cols-2">
            <DashboardSection title="Upcoming appointments">
                {upcomingAppointments.length === 0 ? (
                    <EmptyState>No upcoming appointments.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {upcomingAppointments.map((appointment) => (
                            <li
                                key={appointment.id}
                                className="flex flex-wrap justify-between gap-2 py-3 first:pt-0 last:pb-0"
                            >
                                <span className="text-sm font-medium text-fg">
                                    Dr. {appointment.doctor_name}
                                </span>
                                <span className="text-sm text-fg-muted">
                                    {formatDateTime(appointment.starts_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
            <DashboardSection title="Recent prescriptions">
                {recentPrescriptions.length === 0 ? (
                    <EmptyState>
                        Prescription records are not available in your patient record yet.
                    </EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {recentPrescriptions.map((prescription) => (
                            <li key={prescription} className="py-3 text-sm text-fg">
                                {prescription}
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
            <DashboardSection title="Lab reports awaiting collection">
                {pendingReports.length === 0 ? (
                    <EmptyState>No lab reports are awaiting collection.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {pendingReports.map((report) => (
                            <li
                                key={report.id}
                                className="flex flex-wrap justify-between gap-2 py-3 first:pt-0 last:pb-0"
                            >
                                <span className="text-sm font-medium text-fg">
                                    {report.items.map((item) => item.test_name).join(", ") ||
                                        "Lab report"}
                                </span>
                                <span className="text-sm text-fg-muted">
                                    Ordered {formatDate(report.ordered_at)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
            <DashboardSection title="Outstanding balance">
                {!profile.permissions.billing ? (
                    <EmptyState>Billing information is not available for this account.</EmptyState>
                ) : (
                    <p className="text-2xl font-semibold tabular-nums text-fg">
                        {formatMinorCurrencyString(balance.toString())}
                    </p>
                )}
            </DashboardSection>
        </div>
    );
}

export default function Dashboard(): JSX.Element {
    const navigate = useNavigate();
    const [session, setSession] = useState<Session | null | "loading">("loading");
    const [profile, setProfile] = useState<PatientProfileResponse | null>(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState<string | null>(null);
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

    useEffect(() => {
        if (session === "loading" || session === null || session.role !== "PATIENT") {
            return;
        }

        let active = true;
        setProfileLoading(true);
        setProfileError(null);
        void fetchPatientProfile(String(session.id))
            .then((patientProfile) => {
                if (active) {
                    setProfile(patientProfile);
                }
            })
            .catch((caught: unknown) => {
                if (active) {
                    setProfileError(
                        caught instanceof Error ? caught.message : "Unable to load your dashboard.",
                    );
                }
            })
            .finally(() => {
                if (active) {
                    setProfileLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, [session]);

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
                    <Link to="/" className="text-sm font-semibold tracking-tight text-fg">
                        HMS
                    </Link>
                    <nav className="flex items-center gap-3">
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
                    </nav>
                </div>
            </header>
            {isProfileOpen && <ProfileDrawer onClose={() => setIsProfileOpen(false)} />}

            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
                <div className="mb-8 flex items-center gap-4">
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

                {session.role === "PATIENT" ? (
                    profileError !== null ? (
                        <section
                            className="rounded-xl border border-danger bg-surface p-6"
                            role="alert"
                        >
                            <h2 className="font-semibold text-fg">
                                Your dashboard could not be loaded
                            </h2>
                            <p className="mt-2 text-sm text-fg-muted">{profileError}</p>
                        </section>
                    ) : profileLoading ? (
                        <LoadingState />
                    ) : (
                        <PatientDashboard profile={profile} />
                    )
                ) : (
                    <section className="rounded-xl border border-line bg-surface p-6 shadow-xs">
                        <h2 className="font-semibold text-fg">Dashboard</h2>
                        <p className="mt-2 text-sm text-fg-muted">
                            Role-specific dashboard tools will appear here.
                        </p>
                    </section>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
