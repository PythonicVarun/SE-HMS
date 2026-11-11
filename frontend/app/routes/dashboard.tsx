import type { PatientProfileResponse, RoleDashboardResponse } from "@hms/shared";
import { type JSX, type ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { cancelAppointment, checkInAppointment } from "../lib/appointments";
import { getSession, refreshSession, roleLabels, type Session } from "../lib/auth";
import { fetchRoleDashboard } from "../lib/dashboard";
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

export function LoadingState(): JSX.Element {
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

export function PatientDashboard({
    profile,
}: {
    profile: PatientProfileResponse | null;
}): JSX.Element {
    if (profile === null) {
        return <LoadingState />;
    }

    const upcomingAppointments = profile.appointments
        .filter(isUpcomingAppointment)
        .sort((left, right) => left.starts_at.localeCompare(right.starts_at));
    const recentPrescriptions = profile.consultations
        .filter((consultation) => consultation.prescription != null)
        .slice(0, 5);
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
                    <EmptyState>No prescriptions recorded.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {recentPrescriptions.map((consultation) => (
                            <li key={consultation.prescription_id} className="py-3">
                                <p className="text-xs text-fg-subtle">
                                    {formatDateTime(consultation.prescription?.issued_at ?? "")}
                                </p>
                                <ul className="mt-2 space-y-2">
                                    {consultation.prescription?.items.map((item) => (
                                        <li key={item.id} className="text-sm text-fg">
                                            <span className="font-medium">
                                                {item.drug_name} {item.strength}
                                            </span>
                                            <span className="block text-fg-muted">
                                                {item.dose}, {item.frequency}, {item.duration_days}{" "}
                                                days
                                                {item.instructions ? ` · ${item.instructions}` : ""}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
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
    | "records"
    | "lab-reports";

const patientSections: ReadonlySet<PatientSection> = new Set([
    "overview",
    "appointments",
    "prescriptions",
    "bills",
    "records",
    "lab-reports",
]);

const sectionFromHash = (hash: string): PatientSection => {
    const section = hash.replace(/^#/, "");
    return patientSections.has(section as PatientSection)
        ? (section as PatientSection)
        : "overview";
};

type DoctorDashboardResponse = Extract<RoleDashboardResponse, { role: "DOCTOR" }>;

export function DoctorDashboard({
    dashboard,
}: {
    dashboard: DoctorDashboardResponse;
}): JSX.Element {
    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <DashboardMetric
                    label="Today’s appointments"
                    value={String(dashboard.today_appointments.length)}
                />
                <DashboardMetric label="Checked in" value={String(dashboard.checked_in.length)} />
                <DashboardMetric
                    label="Follow-ups due"
                    value={String(dashboard.follow_ups_due.length)}
                />
                <DashboardMetric
                    label="Lab results pending review"
                    value={String(dashboard.pending_lab_results)}
                />
            </div>
            <DashboardSection title="Today’s schedule">
                {dashboard.today_appointments.length === 0 ? (
                    <EmptyState>No appointments scheduled today.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {dashboard.today_appointments.map((appointment) => (
                            <li
                                key={appointment.id}
                                className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                            >
                                <span className="font-medium">{appointment.patient_name}</span>
                                <span className="text-fg-muted">
                                    {formatDateTime(appointment.starts_at)} ·{" "}
                                    {appointment.status.toLowerCase().replaceAll("_", " ")}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
            <DashboardSection title="This week">
                {dashboard.week_appointments.length === 0 ? (
                    <EmptyState>No appointments scheduled this week.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {dashboard.week_appointments.map((appointment) => (
                            <li
                                key={appointment.id}
                                className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                            >
                                <span className="font-medium">{appointment.patient_name}</span>
                                <span className="text-fg-muted">
                                    {formatDateTime(appointment.starts_at)} ·{" "}
                                    {appointment.status.toLowerCase().replaceAll("_", " ")}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
            <DashboardSection title="Follow-ups due today">
                {dashboard.follow_ups_due.length === 0 ? (
                    <EmptyState>No follow-ups due today.</EmptyState>
                ) : (
                    <ul className="divide-y divide-line">
                        {dashboard.follow_ups_due.map((followUp) => (
                            <li key={followUp.consultation_id} className="py-3 text-sm">
                                <Link
                                    to={`/consultations/${followUp.consultation_id}`}
                                    className="font-medium text-primary hover:underline"
                                >
                                    {followUp.patient_name}
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </DashboardSection>
        </>
    );
}

export function DashboardErrorState({ message }: { message: string }): JSX.Element {
    return (
        <section className="rounded-xl border border-danger bg-surface p-6" role="alert">
            <h2 className="font-semibold text-fg">Your dashboard could not be loaded</h2>
            <p className="mt-2 text-sm text-fg-muted">{message}</p>
        </section>
    );
}

function PatientAppointments({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    const [appointments, setAppointments] = useState(profile.appointments);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const navigate = useNavigate();

    const cancel = async (appointmentId: number): Promise<void> => {
        const reason = window.prompt("Why are you cancelling this appointment?");
        if (reason === null) return;
        if (reason.trim().length === 0) {
            setError("Enter a cancellation reason.");
            return;
        }
        if (!window.confirm("Cancel this appointment? This cannot be undone.")) return;

        setBusyId(appointmentId);
        setError(null);
        try {
            await cancelAppointment(appointmentId, reason);
            setAppointments((current) =>
                current.map((appointment) =>
                    appointment.id === appointmentId
                        ? { ...appointment, status: "CANCELLED" }
                        : appointment,
                ),
            );
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to cancel appointment.");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <DashboardSection title="My appointments">
            {error !== null && (
                <p
                    className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-fg"
                    role="alert"
                >
                    {error}
                </p>
            )}
            {appointments.length === 0 ? (
                <EmptyState>No appointments recorded.</EmptyState>
            ) : (
                <div className="overflow-x-auto rounded-lg border border-line">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-surface-sunken text-xs uppercase tracking-wide text-fg-subtle">
                            <tr>
                                <th className="px-4 py-3">Date and time</th>
                                <th className="px-4 py-3">Doctor</th>
                                <th className="px-4 py-3">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {appointments.map((appointment) => (
                                <tr key={appointment.id} className="border-t border-line">
                                    <td className="whitespace-nowrap px-4 py-3">
                                        {formatDateTime(appointment.starts_at)}
                                    </td>
                                    <td className="px-4 py-3">{appointment.doctor_name}</td>
                                    <td className="px-4 py-3 capitalize">
                                        {appointment.status.toLowerCase().replaceAll("_", " ")}
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        {appointment.status === "BOOKED" ? (
                                            <span className="inline-flex flex-wrap justify-end gap-2">
                                                <button
                                                    type="button"
                                                    disabled={busyId !== null}
                                                    onClick={() =>
                                                        navigate(
                                                            `/book-appointment?doctor=${appointment.doctor_id}&reschedule=${appointment.id}`,
                                                        )
                                                    }
                                                    className="rounded-lg border border-line-strong px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover disabled:opacity-60"
                                                >
                                                    Reschedule
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busyId !== null}
                                                    onClick={() => void cancel(appointment.id)}
                                                    className="rounded-lg border border-danger-line px-3 py-1.5 text-xs font-medium text-danger-soft-fg hover:bg-danger-soft disabled:opacity-60"
                                                >
                                                    {busyId === appointment.id
                                                        ? "Cancelling…"
                                                        : "Cancel"}
                                                </button>
                                            </span>
                                        ) : (
                                            <span className="text-xs text-fg-subtle">
                                                No actions
                                            </span>
                                        )}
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

function PatientPrescriptions({ profile }: { profile: PatientProfileResponse }): JSX.Element {
    const prescriptions = profile.consultations.filter(
        (consultation) => consultation.prescription != null,
    );

    return (
        <DashboardSection title="Prescriptions">
            {prescriptions.length === 0 ? (
                <EmptyState>No prescriptions recorded.</EmptyState>
            ) : (
                <div className="space-y-4">
                    {prescriptions.map((consultation) => (
                        <article
                            key={consultation.prescription_id}
                            className="border-t border-line pt-4 first:border-0 first:pt-0"
                        >
                            <p className="text-xs text-fg-subtle">
                                {formatDateTime(consultation.prescription?.issued_at ?? "")}
                            </p>
                            <ul className="mt-2 space-y-2">
                                {consultation.prescription?.items.map((item) => (
                                    <li key={item.id} className="text-sm text-fg">
                                        <span className="font-medium">
                                            {item.drug_name} {item.strength}
                                        </span>
                                        <span className="block text-fg-muted">
                                            {item.dose}, {item.frequency}, {item.duration_days} days
                                            {item.instructions ? ` · ${item.instructions}` : ""}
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
                <>
                    <button
                        type="button"
                        onClick={() => window.print()}
                        className="mb-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover print:hidden"
                    >
                        Print / save invoices as PDF
                    </button>
                    <div className="invoice-print-sheet">
                        <div className="mb-6 border-b border-line pb-4 text-center">
                            <h2 className="text-xl font-semibold text-fg">HMS General Hospital</h2>
                            <p className="mt-1 text-sm text-fg-muted">
                                Patient invoices · {profile.patient.name}
                            </p>
                        </div>
                        <div className="space-y-5">
                            {profile.invoices.map((invoice) => (
                                <article
                                    key={invoice.id}
                                    className="break-inside-avoid rounded-lg border border-line p-4"
                                >
                                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                                        <p className="font-semibold">Invoice {invoice.number}</p>
                                        <p>
                                            {invoice.issued_at
                                                ? formatDate(invoice.issued_at)
                                                : "Not issued"}
                                        </p>
                                    </div>
                                    <table className="mt-3 w-full text-left text-sm">
                                        <thead>
                                            <tr className="border-b border-line text-xs text-fg-muted">
                                                <th className="py-2">Description</th>
                                                <th className="py-2 text-right">Qty</th>
                                                <th className="py-2 text-right">Unit price</th>
                                                <th className="py-2 text-right">Amount</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {invoice.items?.map((item) => (
                                                <tr key={item.id} className="border-b border-line">
                                                    <td className="py-2">{item.description}</td>
                                                    <td className="py-2 text-right">
                                                        {item.quantity}
                                                    </td>
                                                    <td className="py-2 text-right">
                                                        {formatMinorCurrencyString(
                                                            item.unit_price_minor,
                                                        )}
                                                    </td>
                                                    <td className="py-2 text-right">
                                                        {formatMinorCurrencyString(
                                                            item.amount_minor,
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    <p className="mt-3 text-right text-sm font-semibold">
                                        Total: {formatMinorCurrencyString(invoice.total_minor)}
                                    </p>
                                    <p className="mt-1 text-right text-sm">
                                        Paid:{" "}
                                        {formatMinorCurrencyString(
                                            invoice.payments
                                                .reduce(
                                                    (sum, payment) =>
                                                        sum + BigInt(payment.amount_minor),
                                                    0n,
                                                )
                                                .toString(),
                                        )}
                                    </p>
                                    <p className="mt-1 text-right text-sm">
                                        Status: {invoice.status.toLowerCase().replaceAll("_", " ")}
                                    </p>
                                </article>
                            ))}
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-line print:hidden">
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
                    </div>
                </>
            )}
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
            return <PatientPrescriptions profile={profile} />;
        case "overview":
            return <PatientDashboard profile={profile} />;
    }
}

function RoleDashboard({ role }: { role: Session["role"] }): JSX.Element {
    const [dashboard, setDashboard] = useState<RoleDashboardResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<number | null>(null);

    useEffect(() => {
        if (!["DOCTOR", "RECEPTIONIST", "ADMIN", "SUPER_ADMIN"].includes(role)) {
            setLoading(false);
            return;
        }
        let active = true;
        void fetchRoleDashboard()
            .then((result) => {
                if (active) setDashboard(result);
            })
            .catch((caught: unknown) => {
                if (active)
                    setError(
                        caught instanceof Error ? caught.message : "Unable to load dashboard.",
                    );
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [role]);

    const checkIn = async (appointmentId: number): Promise<void> => {
        setBusyId(appointmentId);
        setError(null);
        try {
            await checkInAppointment(appointmentId);
            setDashboard(await fetchRoleDashboard());
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to check in patient.");
        } finally {
            setBusyId(null);
        }
    };

    const title =
        role === "ADMIN" || role === "SUPER_ADMIN"
            ? "Admin Dashboard"
            : `${roleLabels[role]} Dashboard`;

    const links =
        role === "DOCTOR"
            ? [["Consultation worklist", "/consultations", "Continue checked-in patient visits."]]
            : role === "RECEPTIONIST"
              ? [
                    [
                        "Book an appointment",
                        "/book-appointment",
                        "Schedule a visit for a registered patient.",
                    ],
                    ["Patient directory", "/patients", "Register patients and open their records."],
                    ["Ward occupancy", "/wards", "Review beds and manage admissions."],
                    ["Notifications", "/notifications", "Check appointment and system updates."],
                ]
              : role === "LAB_TECHNICIAN"
                ? [
                      [
                          "Lab orders",
                          "/admin/lab-orders",
                          "Collect samples and enter or verify results.",
                      ],
                  ]
                : role === "ADMIN" || role === "SUPER_ADMIN"
                  ? [
                        ["Staff and users", "/admin/users", "Manage staff accounts and roles."],
                        [
                            "Doctor directory",
                            "/admin/doctors",
                            "Maintain doctor profiles and schedules.",
                        ],
                        [
                            "Lab test catalogue",
                            "/admin/lab-tests",
                            "Manage tests and catalogue prices.",
                        ],
                        ["Lab orders", "/admin/lab-orders", "Review and release test results."],
                        ["Ward occupancy", "/wards", "Manage wards, beds and admissions."],
                        ["Audit log", "/admin/audit-logs", "Review recorded system activity."],
                    ]
                  : [];

    const metrics =
        dashboard === null ? null : dashboard.role === "DOCTOR" ? (
            <DoctorDashboard dashboard={dashboard} />
        ) : dashboard.role === "RECEPTIONIST" ? (
            <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <DashboardMetric
                        label="Today’s appointments"
                        value={String(dashboard.today_appointments.length)}
                    />
                    <DashboardMetric
                        label="Waiting for check-in"
                        value={String(dashboard.check_in_queue.length)}
                    />
                    <DashboardMetric
                        label="Beds available"
                        value={`${dashboard.available_beds} / ${dashboard.total_beds}`}
                    />
                </div>
                <DashboardSection title="Today across all doctors">
                    {dashboard.today_appointments.length === 0 ? (
                        <EmptyState>No appointments scheduled today.</EmptyState>
                    ) : (
                        <ul className="divide-y divide-line">
                            {dashboard.today_appointments.map((appointment) => (
                                <li
                                    key={appointment.id}
                                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                                >
                                    <span>
                                        <span className="font-medium">
                                            {appointment.patient_name} · Dr.{" "}
                                            {appointment.doctor_name}
                                        </span>
                                        <span className="block text-fg-muted">
                                            {formatDateTime(appointment.starts_at)} ·{" "}
                                            {appointment.status.toLowerCase().replaceAll("_", " ")}
                                        </span>
                                    </span>
                                    {appointment.status === "BOOKED" && (
                                        <button
                                            type="button"
                                            disabled={busyId !== null}
                                            onClick={() => void checkIn(appointment.id)}
                                            className="rounded-lg border border-line-strong px-3 py-1.5 text-xs font-medium disabled:opacity-60"
                                        >
                                            {busyId === appointment.id
                                                ? "Checking in…"
                                                : "Check in"}
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    )}
                </DashboardSection>
                <DashboardSection title="Unpaid invoices">
                    {dashboard.unpaid_invoices.length === 0 ? (
                        <EmptyState>No unpaid invoices.</EmptyState>
                    ) : (
                        <ul className="divide-y divide-line">
                            {dashboard.unpaid_invoices.map((invoice) => (
                                <li
                                    key={invoice.id}
                                    className="flex flex-wrap justify-between gap-2 py-3 text-sm"
                                >
                                    <span>
                                        {invoice.patient_name} · {invoice.number}
                                    </span>
                                    <span className="font-medium tabular-nums">
                                        {formatMinorCurrencyString(invoice.outstanding_minor)}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </DashboardSection>
            </>
        ) : (
            <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <DashboardMetric
                        label="Occupancy"
                        value={`${dashboard.occupied_beds} / ${dashboard.total_beds}`}
                    />
                    <DashboardMetric
                        label="Payments received this month"
                        value={formatMinorCurrencyString(dashboard.revenue_minor)}
                    />
                    <DashboardMetric label="Active users" value={String(dashboard.active_users)} />
                    <DashboardMetric
                        label="Appointments this week"
                        value={String(
                            dashboard.appointment_volume.reduce((sum, day) => sum + day.count, 0),
                        )}
                    />
                </div>
                <DashboardSection title="Appointment volume · 7 days">
                    <ul className="space-y-3">
                        {dashboard.appointment_volume.map((day) => (
                            <li
                                key={day.date}
                                className="grid grid-cols-[5rem_1fr_2rem] items-center gap-3 text-sm"
                            >
                                <span className="text-fg-muted">{formatDate(day.date)}</span>
                                <span className="h-2 overflow-hidden rounded-full bg-surface-sunken">
                                    <span
                                        className="block h-full rounded-full bg-primary"
                                        style={{
                                            width: `${(Math.min(day.count, Math.max(...dashboard.appointment_volume.map((item) => item.count), 1)) / Math.max(...dashboard.appointment_volume.map((item) => item.count), 1)) * 100}%`,
                                        }}
                                    />
                                </span>
                                <span className="text-right tabular-nums">{day.count}</span>
                            </li>
                        ))}
                    </ul>
                </DashboardSection>
            </>
        );

    return (
        <section>
            <h2 className="sr-only">{title} actions</h2>
            {error !== null && (
                <p
                    className="mb-4 rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-fg"
                    role="alert"
                >
                    {error}
                </p>
            )}
            {loading ? <LoadingState /> : metrics}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {links.map(([label, href, description]) => (
                    <Link
                        key={href}
                        to={href}
                        className="rounded-xl border border-line bg-surface p-5 shadow-xs transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
                    >
                        <h3 className="font-semibold text-fg">{label}</h3>
                        <p className="mt-2 text-sm text-fg-muted">{description}</p>
                        <span className="mt-4 inline-block text-sm font-medium text-primary">
                            Open →
                        </span>
                    </Link>
                ))}
            </div>
        </section>
    );
}

function DashboardMetric({ label, value }: { label: string; value: string }): JSX.Element {
    return (
        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
            <h2 className="text-sm font-medium text-fg-muted">{label}</h2>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-fg">{value}</p>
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
        <div className="dashboard-page flex min-h-screen flex-col bg-canvas text-fg">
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
                        <DashboardErrorState message={profileError} />
                    ) : profileLoading || profile === null ? (
                        <LoadingState />
                    ) : (
                        <PatientSectionContent
                            profile={profile}
                            section={sectionFromHash(location.hash)}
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
