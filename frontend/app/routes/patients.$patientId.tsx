import type { PatientProfileResponse } from "@hms/shared";
import { toTitleCase } from "@hms/shared";
import { type JSX, type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatDate, formatDateTime, formatMinorCurrencyString } from "../lib/format";
import { fetchPatientProfile } from "../lib/patients";
import type { Route } from "./+types/patients.$patientId";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Patient profile | HMS" }];
}

interface SectionProps {
    title: string;
    children: ReactNode;
}

function Section({ title, children }: SectionProps): JSX.Element {
    return (
        <section className="border-t border-line py-6">
            <h2 className="text-lg font-semibold text-fg">{title}</h2>
            <div className="mt-4">{children}</div>
        </section>
    );
}

const displayValue = (value: string | null | undefined): string => value ?? "Not recorded";

export default function PatientProfile(): JSX.Element {
    const navigate = useNavigate();
    const { patientId } = useParams();
    const [profile, setProfile] = useState<PatientProfileResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (getSession() === null) {
            navigate("/login", { replace: true });
        }
    }, [navigate]);

    useEffect(() => {
        if (patientId === undefined || getSession() === null) {
            return;
        }

        let active = true;
        setLoading(true);
        setError(null);

        const loadProfile = async (): Promise<void> => {
            try {
                const response = await fetchPatientProfile(patientId);
                if (active) {
                    setProfile(response);
                }
            } catch (caught: unknown) {
                if (active) {
                    setError(
                        caught instanceof Error
                            ? caught.message
                            : "Unable to load this patient profile.",
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        void loadProfile();
        return () => {
            active = false;
        };
    }, [patientId]);

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <Link
                    to="/patients"
                    className="text-sm font-medium text-primary hover:text-primary-hover"
                >
                    Back to patient directory
                </Link>

                {loading ? (
                    <div
                        className="mt-6 space-y-4"
                        role="status"
                        aria-label="Loading patient profile"
                        aria-busy="true"
                    >
                        <div className="h-8 w-64 animate-pulse rounded-md bg-line" />
                        <div className="h-24 animate-pulse rounded-md bg-line" />
                        <div className="h-48 animate-pulse rounded-md bg-line" />
                    </div>
                ) : error !== null || profile === null ? (
                    <section className="mt-6 border-t border-line py-8" role="alert">
                        <h1 className="text-xl font-semibold text-fg">
                            Patient profile unavailable
                        </h1>
                        <p className="mt-2 text-sm text-fg-muted">
                            {error ?? "This patient record could not be loaded."}
                        </p>
                    </section>
                ) : (
                    <>
                        <header className="mt-6 border-b border-line pb-6">
                            <p className="font-mono text-xs text-fg-subtle">
                                {profile.patient.mrn}
                            </p>
                            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">
                                {profile.patient.name}
                            </h1>
                            <p className="mt-2 text-sm text-fg-muted">
                                {toTitleCase(profile.patient.gender)} · Born{" "}
                                {formatDate(profile.patient.date_of_birth)}
                            </p>
                        </header>

                        <Section title="Demographics">
                            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                                <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                        Phone
                                    </dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {displayValue(profile.patient.phone)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                        Address
                                    </dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {displayValue(profile.patient.address)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                        Emergency contact
                                    </dt>
                                    <dd className="mt-1 text-sm text-fg">
                                        {displayValue(profile.patient.emergency_contact)}
                                    </dd>
                                </div>
                                {profile.permissions.clinical && (
                                    <>
                                        <div>
                                            <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                                Blood group
                                            </dt>
                                            <dd className="mt-1 text-sm text-fg">
                                                {profile.patient.blood_group?.replace("_", " ") ??
                                                    "Not recorded"}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                                Allergies
                                            </dt>
                                            <dd className="mt-1 text-sm text-fg">
                                                {displayValue(profile.patient.allergies)}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                                Chronic conditions
                                            </dt>
                                            <dd className="mt-1 text-sm text-fg">
                                                {displayValue(profile.patient.chronic_conditions)}
                                            </dd>
                                        </div>
                                    </>
                                )}
                            </dl>
                        </Section>

                        <Section title="Appointment history">
                            {profile.appointments.length === 0 ? (
                                <p className="text-sm text-fg-muted">No appointments recorded.</p>
                            ) : (
                                <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                                    <table className="w-full text-sm">
                                        <thead className="bg-surface-sunken text-left text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                            <tr>
                                                <th className="px-4 py-3">Date and time</th>
                                                <th className="px-4 py-3">Doctor</th>
                                                <th className="px-4 py-3">Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {profile.appointments.map((appointment) => (
                                                <tr
                                                    key={appointment.id}
                                                    className="border-t border-line"
                                                >
                                                    <td className="whitespace-nowrap px-4 py-3">
                                                        {formatDateTime(appointment.starts_at)}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {appointment.doctor_name}
                                                    </td>
                                                    <td className="px-4 py-3">
                                                        {appointment.status
                                                            .toLowerCase()
                                                            .replaceAll("_", " ")}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </Section>

                        {profile.permissions.clinical && (
                            <>
                                <Section title="Consultation history">
                                    {profile.consultations.length === 0 ? (
                                        <p className="text-sm text-fg-muted">
                                            No consultations recorded.
                                        </p>
                                    ) : (
                                        <div className="space-y-4">
                                            {profile.consultations.map((consultation) => (
                                                <article
                                                    key={consultation.id}
                                                    className="border-l-2 border-primary-line pl-4"
                                                >
                                                    <p className="text-xs text-fg-subtle">
                                                        {consultation.completed_at
                                                            ? formatDateTime(
                                                                  consultation.completed_at,
                                                              )
                                                            : "In progress"}
                                                    </p>
                                                    <h3 className="mt-1 text-sm font-semibold text-fg">
                                                        {consultation.chief_complaint}
                                                    </h3>
                                                    {consultation.prescription_id && (
                                                        <Link
                                                            to={`/consultations/${consultation.id}`}
                                                            className="mt-2 inline-flex text-sm font-medium text-primary-soft-fg hover:underline"
                                                        >
                                                            View / print prescription
                                                        </Link>
                                                    )}
                                                    <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                                                        <div>
                                                            <dt className="text-xs font-medium text-fg-subtle">
                                                                Findings
                                                            </dt>
                                                            <dd className="mt-1 text-sm text-fg">
                                                                {displayValue(
                                                                    consultation.findings,
                                                                )}
                                                            </dd>
                                                        </div>
                                                        <div>
                                                            <dt className="text-xs font-medium text-fg-subtle">
                                                                Diagnosis
                                                            </dt>
                                                            <dd className="mt-1 text-sm text-fg">
                                                                {displayValue(
                                                                    consultation.diagnosis,
                                                                )}
                                                            </dd>
                                                        </div>
                                                        <div>
                                                            <dt className="text-xs font-medium text-fg-subtle">
                                                                Advice
                                                            </dt>
                                                            <dd className="mt-1 text-sm text-fg">
                                                                {displayValue(consultation.advice)}
                                                            </dd>
                                                        </div>
                                                        <div>
                                                            <dt className="text-xs font-medium text-fg-subtle">
                                                                Follow-up
                                                            </dt>
                                                            <dd className="mt-1 text-sm text-fg">
                                                                {consultation.follow_up_date
                                                                    ? formatDate(
                                                                          consultation.follow_up_date,
                                                                      )
                                                                    : "Not scheduled"}
                                                            </dd>
                                                        </div>
                                                    </dl>
                                                </article>
                                            ))}
                                        </div>
                                    )}
                                </Section>

                                <Section title="Lab reports">
                                    {profile.lab_reports.length === 0 ? (
                                        <p className="text-sm text-fg-muted">
                                            No lab reports recorded.
                                        </p>
                                    ) : (
                                        <div className="space-y-4">
                                            {profile.lab_reports.map((report) => (
                                                <article
                                                    key={report.id}
                                                    className="border-t border-line pt-4 first:border-0 first:pt-0"
                                                >
                                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                                        <h3 className="text-sm font-semibold text-fg">
                                                            Lab order #{report.id}
                                                        </h3>
                                                        <p className="text-xs text-fg-subtle">
                                                            {formatDateTime(report.ordered_at)} ·{" "}
                                                            {report.status
                                                                .toLowerCase()
                                                                .replaceAll("_", " ")}
                                                        </p>
                                                    </div>
                                                    <ul className="mt-3 divide-y divide-line">
                                                        {report.items.map((item) => (
                                                            <li
                                                                key={`${report.id}-${item.test_name}`}
                                                                className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-2 text-sm"
                                                            >
                                                                <span className="font-medium text-fg">
                                                                    {item.test_name}
                                                                </span>
                                                                <span className="text-fg-muted">
                                                                    {displayValue(item.value)}
                                                                    {item.unit
                                                                        ? ` ${item.unit}`
                                                                        : ""}
                                                                    {item.reference_range
                                                                        ? ` (reference ${item.reference_range})`
                                                                        : ""}
                                                                    {item.abnormal_flag
                                                                        ? " · Abnormal"
                                                                        : ""}
                                                                    {item.report_file_url ? (
                                                                        <a
                                                                            className="ml-3 font-medium text-primary hover:text-primary-hover"
                                                                            href={
                                                                                item.report_file_url
                                                                            }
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
                                </Section>
                            </>
                        )}

                        {profile.permissions.billing && (
                            <Section title="Invoices and billing">
                                {profile.invoices.length === 0 ? (
                                    <p className="text-sm text-fg-muted">No invoices recorded.</p>
                                ) : (
                                    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                                        <table className="w-full text-sm">
                                            <thead className="bg-surface-sunken text-left text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                                <tr>
                                                    <th className="px-4 py-3">Invoice</th>
                                                    <th className="px-4 py-3">Issued</th>
                                                    <th className="px-4 py-3">Status</th>
                                                    <th className="px-4 py-3 text-right">Total</th>
                                                    <th className="px-4 py-3">Payments</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {profile.invoices.map((invoice) => (
                                                    <tr
                                                        key={invoice.id}
                                                        className="border-t border-line"
                                                    >
                                                        <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                                                            {invoice.number}
                                                        </td>
                                                        <td className="whitespace-nowrap px-4 py-3">
                                                            {invoice.issued_at
                                                                ? formatDate(invoice.issued_at)
                                                                : "Not issued"}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            {invoice.status
                                                                .toLowerCase()
                                                                .replaceAll("_", " ")}
                                                        </td>
                                                        <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                                                            {formatMinorCurrencyString(
                                                                invoice.total_minor,
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3">
                                                            {invoice.payments.length === 0
                                                                ? "No payments"
                                                                : invoice.payments
                                                                      .map(
                                                                          (payment) =>
                                                                              `${formatMinorCurrencyString(payment.amount_minor)} · ${payment.method.toLowerCase().replaceAll("_", " ")} · ${formatDate(payment.received_at)}`,
                                                                      )
                                                                      .join("; ")}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </Section>
                        )}
                    </>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
