import type { PatientProfileResponse } from "@hms/shared";
import { type JSX, type ReactNode, useEffect, useState } from "react";
//import { useLocation, useNavigate } from "react-router";
import { Link, useLocation, useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession, refreshSession, roleLabels, type Session } from "../lib/auth";
import { formatDate, formatDateTime, formatMinorCurrencyString, initials } from "../lib/format";
import { fetchCurrentPatientProfile } from "../lib/patients";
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

function PatientBills({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    return (
        <DashboardSection title="Bills and invoices">
            {profile.invoices.length === 0 ? (
                <EmptyState>No invoices recorded.</EmptyState>
            ) : (
                <div className="space-y-4">
                    {profile.invoices.map((invoice) => {
                        const paidMinor = invoice.payments.reduce(
                            (paid, payment) => paid + BigInt(payment.amount_minor),
                            0n,
                        );
                        const outstandingMinor = BigInt(invoice.total_minor) - paidMinor;

                        return (
                            <article key={invoice.id} className="rounded-lg border border-line p-4">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <p className="font-mono text-sm font-medium text-fg">
                                            {invoice.number}
                                        </p>
                                        <p className="mt-1 text-sm text-fg-muted">
                                            {invoice.issued_at
                                                ? `Issued ${formatDate(invoice.issued_at)}`
                                                : "Not issued"}
                                        </p>
                                    </div>
                                    <span className="rounded-full bg-surface-sunken px-3 py-1 text-xs font-medium text-fg-muted">
                                        {invoice.status.toLowerCase().replaceAll("_", " ")}
                                    </span>
                                </div>
                                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                                    <div>
                                        <dt className="text-fg-subtle">Total</dt>
                                        <dd className="mt-1 font-semibold tabular-nums text-fg">
                                            {formatMinorCurrencyString(invoice.total_minor)}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-fg-subtle">Paid</dt>
                                        <dd className="mt-1 font-semibold tabular-nums text-fg">
                                            {formatMinorCurrencyString(paidMinor.toString())}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-fg-subtle">Outstanding</dt>
                                        <dd className="mt-1 font-semibold tabular-nums text-fg">
                                            {formatMinorCurrencyString(
                                                (outstandingMinor > 0n
                                                    ? outstandingMinor
                                                    : 0n
                                                ).toString(),
                                            )}
                                        </dd>
                                    </div>
                                </dl>
                                {invoice.payments.length > 0 && (
                                    <div className="mt-4 border-t border-line pt-3">
                                        <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                            Payments
                                        </p>
                                        <ul className="mt-2 space-y-1 text-sm text-fg-muted">
                                            {invoice.payments.map((payment) => (
                                                <li key={`${invoice.id}-${payment.received_at}`}>
                                                    {formatMinorCurrencyString(
                                                        payment.amount_minor,
                                                    )}{" "}
                                                    ·{" "}
                                                    {payment.method
                                                        .toLowerCase()
                                                        .replaceAll("_", " ")}{" "}
                                                    · {formatDate(payment.received_at)}
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                                <p className="mt-4 text-xs text-fg-subtle">
                                    Invoice PDF download is unavailable because the billing API does
                                    not currently provide a PDF URL or download endpoint.
                                </p>
                            </article>
                        );
                    })}
                </div>
            )}
        </DashboardSection>
    );
}

function PatientDashboard({
    profile,
    section,
}: {
    profile: PatientProfileResponse | null;
    section: string;
}): JSX.Element {
    if (profile === null) {
        return <LoadingState />;
    }

    if (section === "bills") {
        return <PatientBills profile={profile} />;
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

function RoleDashboard({ role }: { role: Session["role"] }): JSX.Element {
    const title =
        role === "ADMIN" || role === "SUPER_ADMIN"
            ? "Admin Dashboard"
            : `${roleLabels[role]} Dashboard`;

    return (
        <section className="rounded-xl border border-line bg-surface p-6 shadow-xs">
            <h2 className="font-semibold text-fg">{title}</h2>
            <p className="mt-2 text-sm text-fg-muted">
                Role-specific dashboard tools will appear here.
            </p>
        </section>
    );
}

export default function Dashboard(): JSX.Element {
    const navigate = useNavigate();
    const location = useLocation();
    const [session, setSession] = useState<Session | null | "loading">("loading");
    const [profile, setProfile] = useState<PatientProfileResponse | null>(null);
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState<string | null>(null);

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
        void fetchCurrentPatientProfile()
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
            <SiteHeader />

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
                        <PatientDashboard
                            profile={profile}
                            section={location.hash.slice(1) || "overview"}
                        />
                    )
                ) : (
                    <RoleDashboard role={session.role} />
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
