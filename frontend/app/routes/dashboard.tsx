import type { PatientProfileResponse } from "@hms/shared";
import { type JSX, type ReactNode, useEffect, useState } from "react";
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

type PatientSection =
    | "overview"
    | "appointments"
    | "prescriptions"
    | "bills"
    | "medicines"
    | "records"
    | "lab-reports"
    | "messages";

const patientSections: ReadonlySet<PatientSection> = new Set([
    "overview",
    "appointments",
    "prescriptions",
    "bills",
    "medicines",
    "records",
    "lab-reports",
    "messages",
]);

const sectionFromHash = (hash: string): PatientSection => {
    const section = hash.replace(/^#/, "");
    return patientSections.has(section as PatientSection)
        ? (section as PatientSection)
        : "overview";
};

function PatientAppointments({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    return (
        <DashboardSection title="My appointments">
            {profile.appointments.length === 0 ? (
                <EmptyState>No appointments recorded.</EmptyState>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-surface-sunken text-xs uppercase tracking-wide text-fg-subtle">
                            <tr>
                                <th className="px-4 py-3">Date and time</th>
                                <th className="px-4 py-3">Doctor</th>
                                <th className="px-4 py-3">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {profile.appointments.map((appointment) => (
                                <tr key={appointment.id} className="border-t border-line">
                                    <td className="whitespace-nowrap px-4 py-3">
                                        {formatDateTime(appointment.starts_at)}
                                    </td>
                                    <td className="px-4 py-3">{appointment.doctor_name}</td>
                                    <td className="px-4 py-3 capitalize">
                                        {appointment.status.toLowerCase().replaceAll("_", " ")}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </DashboardSection>
    );
}

function PatientRecords({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    return (
        <DashboardSection title="Medical records">
            {profile.consultations.length === 0 ? (
                <EmptyState>No medical records recorded.</EmptyState>
            ) : (
                <div className="space-y-4">
                    {profile.consultations.map((consultation) => (
                        <article
                            key={consultation.id}
                            className="border-l-2 border-primary-line pl-4"
                        >
                            <p className="text-xs text-fg-subtle">
                                {consultation.completed_at
                                    ? formatDateTime(consultation.completed_at)
                                    : "In progress"}
                            </p>
                            <h3 className="mt-1 text-sm font-semibold text-fg">
                                {consultation.chief_complaint}
                            </h3>
                            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                                <div>
                                    <dt className="text-xs font-medium text-fg-subtle">Findings</dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {consultation.findings ?? "Not recorded"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-fg-subtle">
                                        Diagnosis
                                    </dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {consultation.diagnosis ?? "Not recorded"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-fg-subtle">Advice</dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {consultation.advice ?? "Not recorded"}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium text-fg-subtle">
                                        Follow-up
                                    </dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {consultation.follow_up_date
                                            ? formatDate(consultation.follow_up_date)
                                            : "Not scheduled"}
                                    </dd>
                                </div>
                            </dl>
                        </article>
                    ))}
                </div>
            )}
        </DashboardSection>
    );
}

function PatientLabReports({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    return (
        <DashboardSection title="Lab reports">
            {profile.lab_reports.length === 0 ? (
                <EmptyState>No lab reports recorded.</EmptyState>
            ) : (
                <div className="space-y-4">
                    {profile.lab_reports.map((report) => (
                        <article
                            key={report.id}
                            className="border-t border-line pt-4 first:border-0 first:pt-0"
                        >
                            <div className="flex flex-wrap justify-between gap-2">
                                <h3 className="text-sm font-semibold text-fg">
                                    Lab order #{report.id}
                                </h3>
                                <p className="text-xs text-fg-subtle">
                                    {formatDateTime(report.ordered_at)} ·{" "}
                                    {report.status.toLowerCase().replaceAll("_", " ")}
                                </p>
                            </div>
                            <ul className="mt-3 divide-y divide-line">
                                {report.items.map((item) => (
                                    <li
                                        key={`${report.id}-${item.test_name}`}
                                        className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                                    >
                                        <span className="font-medium text-fg">
                                            {item.test_name}
                                        </span>
                                        <span className="text-fg-muted">
                                            {item.value ?? "Pending"}
                                            {item.unit ? ` ${item.unit}` : ""}
                                            {item.abnormal_flag ? " · Abnormal" : ""}
                                            {item.report_file_url ? (
                                                <a
                                                    className="ml-3 font-medium text-primary hover:text-primary-hover"
                                                    href={item.report_file_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                >
                                                    Open report
                                                </a>
                                            ) : null}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </article>
                    ))}
                </div>
            )}
        </DashboardSection>
    );
}

function PatientBills({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    if (!profile.permissions.billing) {
        return (
            <DashboardSection title="Bills">
                <EmptyState>Billing information is not available for this account.</EmptyState>
            </DashboardSection>
        );
    }

    return (
        <DashboardSection title="Bills">
            {profile.invoices.length === 0 ? (
                <EmptyState>No invoices recorded.</EmptyState>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-surface-sunken text-xs uppercase tracking-wide text-fg-subtle">
                            <tr>
                                <th className="px-4 py-3">Invoice</th>
                                <th className="px-4 py-3">Issued</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3 text-right">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {profile.invoices.map((invoice) => (
                                <tr key={invoice.id} className="border-t border-line">
                                    <td className="px-4 py-3 font-mono text-xs">
                                        {invoice.number}
                                    </td>
                                    <td className="px-4 py-3">
                                        {invoice.issued_at
                                            ? formatDate(invoice.issued_at)
                                            : "Not issued"}
                                    </td>
                                    <td className="px-4 py-3 capitalize">
                                        {invoice.status.toLowerCase().replaceAll("_", " ")}
                                    </td>
                                    <td className="px-4 py-3 text-right tabular-nums">
                                        {formatMinorCurrencyString(invoice.total_minor)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </DashboardSection>
    );
}

function UnavailablePatientSection({
    title,
    message,
}: {
    title: string;
    message: string;
}): JSX.Element {
    return (
        <DashboardSection title={title}>
            <EmptyState>{message}</EmptyState>
        </DashboardSection>
    );
}

function PatientSectionContent({
    section,
    profile,
}: {
    section: PatientSection;
    profile: PatientProfileResponse;
}): JSX.Element {
    switch (section) {
        case "appointments":
            return <PatientAppointments profile={profile} />;
        case "bills":
            return <PatientBills profile={profile} />;
        case "records":
            return <PatientRecords profile={profile} />;
        case "lab-reports":
            return <PatientLabReports profile={profile} />;
        case "prescriptions":
            return (
                <UnavailablePatientSection
                    title="Prescriptions"
                    message="Prescription records are not available in your patient portal yet."
                />
            );
        case "medicines":
            return (
                <UnavailablePatientSection
                    title="Medicines"
                    message="Medicine records are not available in your patient portal yet."
                />
            );
        case "messages":
            return (
                <UnavailablePatientSection
                    title="Messages"
                    message="You do not have any messages in your patient portal yet."
                />
            );
        case "overview":
            return <PatientDashboard profile={profile} />;
    }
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
                {role === "DOCTOR"
                    ? "Review checked-in patients and continue their consultations."
                    : "Role-specific dashboard tools will appear here."}
            </p>
            {role === "DOCTOR" && (
                <Link
                    to="/consultations"
                    className="mt-4 inline-flex rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
                >
                    Open consultation worklist
                </Link>
            )}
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
                    ) : profileLoading || profile === null ? (
                        <LoadingState />
                    ) : (
                        <PatientSectionContent
                            section={sectionFromHash(location.hash)}
                            profile={profile}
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
