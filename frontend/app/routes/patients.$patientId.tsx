import type {
    AdminUserListResponse,
    PatientProfileResponse,
    RecordPaymentRequest,
    UpdateUserRoleRequest,
    UserRole,
} from "@hms/shared";
import { toTitleCase } from "@hms/shared";
import { Fragment, type JSX, type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { fetchAdminDoctors } from "../lib/admin-doctors";
import { AdminUserApiError, fetchAdminUsers, updateAdminUserRole } from "../lib/admin-users";
import { getSession, roleLabels } from "../lib/auth";
import { BillingApiError, recordInvoicePayment } from "../lib/billing";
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

const outstandingMinor = (totalMinor: string, payments: { amount_minor: string }[]): string => {
    const outstanding =
        BigInt(totalMinor) -
        payments.reduce((paid, payment) => paid + BigInt(payment.amount_minor), 0n);
    return (outstanding > 0n ? outstanding : 0n).toString();
};

export default function PatientProfile(): JSX.Element {
    const navigate = useNavigate();
    const { patientId } = useParams();
    const [profile, setProfile] = useState<PatientProfileResponse | null>(null);
    const [adminUser, setAdminUser] = useState<AdminUserListResponse["users"][number] | null>(null);
    const [sessionRole, setSessionRole] = useState<UserRole | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [roleLoading, setRoleLoading] = useState(false);
    const [roleAccountLoading, setRoleAccountLoading] = useState(false);
    const [roleSuccess, setRoleSuccess] = useState<string | null>(null);
    const [roleError, setRoleError] = useState<string | null>(null);
    const [selectedRole, setSelectedRole] = useState<"RECEPTIONIST" | "DOCTOR" | "ADMIN">(
        "RECEPTIONIST",
    );
    const [specialisations, setSpecialisations] = useState<{ id: number; name: string }[]>([]);
    const [doctorForm, setDoctorForm] = useState<
        NonNullable<UpdateUserRoleRequest["doctor_profile"]>
    >({
        specialisation_id: 0,
        qualification: "",
        registration_no: "",
        years_experience: 0,
        consultation_fee_minor: 0,
        bio: "",
    });
    const [paymentInvoiceId, setPaymentInvoiceId] = useState<number | null>(null);
    const [paymentAmount, setPaymentAmount] = useState("");
    const [paymentMethod, setPaymentMethod] = useState<RecordPaymentRequest["method"]>("CASH");
    const [paymentReference, setPaymentReference] = useState("");
    const [paymentLoading, setPaymentLoading] = useState(false);
    const [paymentError, setPaymentError] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) {
            navigate("/login", { replace: true });
        } else {
            setSessionRole(session.role);
        }
    }, [navigate]);

    const canRecordPayment =
        sessionRole === "RECEPTIONIST" || sessionRole === "ADMIN" || sessionRole === "SUPER_ADMIN";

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

    useEffect(() => {
        if (sessionRole !== "ADMIN" && sessionRole !== "SUPER_ADMIN") {
            return;
        }

        let active = true;
        const loadAdminUser = async (): Promise<void> => {
            setRoleAccountLoading(true);
            try {
                const response = await fetchAdminUsers();
                if (active && profile !== null) {
                    const patientUser = response.users.find(
                        (user) => user.patient_id === profile.patient.id,
                    );
                    setAdminUser(patientUser ?? null);
                }
            } catch (caught: unknown) {
                if (active) {
                    setRoleError(
                        caught instanceof AdminUserApiError && caught.status === 403
                            ? "Your role cannot manage account roles."
                            : caught instanceof Error
                              ? caught.message
                              : "Unable to load the patient's account role.",
                    );
                }
            } finally {
                if (active) {
                    setRoleAccountLoading(false);
                }
            }

            try {
                const doctorData = await fetchAdminDoctors(
                    new URLSearchParams({ page: "1", pageSize: "1" }),
                );
                if (active) {
                    setSpecialisations(doctorData.specialisations);
                    setDoctorForm((current) => ({
                        ...current,
                        specialisation_id:
                            current.specialisation_id || doctorData.specialisations[0]?.id || 0,
                    }));
                }
            } catch (caught: unknown) {
                if (active) {
                    setRoleError(
                        caught instanceof Error
                            ? caught.message
                            : "Unable to load doctor specialisations.",
                    );
                }
            }
        };

        void loadAdminUser();
        return () => {
            active = false;
        };
    }, [profile, sessionRole]);

    const changeRole = async (): Promise<void> => {
        if (adminUser === null || profile === null || roleLoading) {
            return;
        }

        if (
            !window.confirm(
                `Change ${profile.patient.name}'s role from ${roleLabels[adminUser.role]} to ${roleLabels[selectedRole]}?`,
            )
        ) {
            return;
        }

        setRoleLoading(true);
        setRoleError(null);
        setRoleSuccess(null);
        try {
            const request: UpdateUserRoleRequest = {
                role: selectedRole,
                ...(selectedRole === "DOCTOR" ? { doctor_profile: doctorForm } : {}),
            };
            const updated = await updateAdminUserRole(adminUser.id, request);
            setAdminUser((current) =>
                current === null ? current : { ...current, role: updated.role },
            );
            setRoleSuccess(`The patient's role was changed to ${roleLabels[updated.role]}.`);
        } catch (caught: unknown) {
            setRoleError(
                caught instanceof Error ? caught.message : "Unable to change the patient's role.",
            );
        } finally {
            setRoleLoading(false);
        }
    };

    const submitPayment = async (invoiceId: number): Promise<void> => {
        const amount = Number(paymentAmount);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
            setPaymentError("Enter a whole amount in paise.");
            return;
        }
        if (paymentReference.trim().length === 0) {
            setPaymentError("Enter a payment reference.");
            return;
        }

        setPaymentLoading(true);
        setPaymentError(null);
        try {
            const updated = await recordInvoicePayment(invoiceId, {
                amount_minor: String(amount),
                method: paymentMethod,
                reference: paymentReference.trim(),
            });
            setProfile((current) => {
                if (current === null) {
                    return current;
                }
                return {
                    ...current,
                    invoices: current.invoices.map((invoice) =>
                        invoice.id === updated.id
                            ? {
                                  ...invoice,
                                  status: updated.status,
                                  total_minor: updated.total_minor,
                                  payments: updated.payments.map((payment) => ({
                                      amount_minor: payment.amount_minor,
                                      method: payment.method,
                                      received_at: payment.received_at,
                                  })),
                              }
                            : invoice,
                    ),
                };
            });
            setPaymentInvoiceId(null);
            setPaymentAmount("");
            setPaymentReference("");
        } catch (caught: unknown) {
            setPaymentError(
                caught instanceof BillingApiError
                    ? caught.message
                    : caught instanceof Error
                      ? caught.message
                      : "Unable to record the payment.",
            );
        } finally {
            setPaymentLoading(false);
        }
    };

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
                            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                                <div>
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
                                </div>
                                {sessionRole === "ADMIN" || sessionRole === "SUPER_ADMIN" ? (
                                    <div className="sm:text-right">
                                        <p className="text-sm text-fg-muted">
                                            Current role:{" "}
                                            <span className="font-medium text-fg">
                                                {roleAccountLoading
                                                    ? "Loading..."
                                                    : adminUser === null
                                                      ? "Not linked"
                                                      : roleLabels[adminUser.role]}
                                            </span>
                                        </p>
                                        {adminUser?.role === "PATIENT" && (
                                            <div className="mt-3 flex items-center gap-2 sm:justify-end">
                                                <label
                                                    htmlFor="patient-new-role"
                                                    className="text-sm text-fg-muted"
                                                >
                                                    New role
                                                </label>
                                                <select
                                                    id="patient-new-role"
                                                    className="rounded-lg border border-line bg-surface px-3 py-2 text-sm text-fg"
                                                    value={selectedRole}
                                                    disabled={roleLoading}
                                                    onChange={(event) =>
                                                        setSelectedRole(
                                                            event.target.value as
                                                                | "RECEPTIONIST"
                                                                | "DOCTOR"
                                                                | "ADMIN",
                                                        )
                                                    }
                                                >
                                                    <option value="RECEPTIONIST">
                                                        Receptionist
                                                    </option>
                                                    <option value="DOCTOR">Doctor</option>
                                                    <option value="ADMIN">Admin</option>
                                                </select>
                                                <button
                                                    type="button"
                                                    className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                                                    disabled={roleLoading}
                                                    onClick={() => void changeRole()}
                                                >
                                                    {roleLoading
                                                        ? "Changing role..."
                                                        : "Change role"}
                                                </button>
                                            </div>
                                        )}
                                        {adminUser?.role === "PATIENT" &&
                                            selectedRole === "DOCTOR" && (
                                                <div className="mt-4 grid gap-3 text-left sm:grid-cols-2">
                                                    <label className="text-sm text-fg-muted">
                                                        Specialisation
                                                        <select
                                                            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                            value={doctorForm.specialisation_id}
                                                            disabled={roleLoading}
                                                            onChange={(event) =>
                                                                setDoctorForm((current) => ({
                                                                    ...current,
                                                                    specialisation_id: Number(
                                                                        event.target.value,
                                                                    ),
                                                                }))
                                                            }
                                                        >
                                                            <option value={0} disabled>
                                                                Select specialisation
                                                            </option>
                                                            {specialisations.map(
                                                                (specialisation) => (
                                                                    <option
                                                                        key={specialisation.id}
                                                                        value={specialisation.id}
                                                                    >
                                                                        {specialisation.name}
                                                                    </option>
                                                                ),
                                                            )}
                                                        </select>
                                                    </label>
                                                    <label className="text-sm text-fg-muted">
                                                        Qualification
                                                        <input
                                                            required
                                                            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                            value={doctorForm.qualification}
                                                            disabled={roleLoading}
                                                            onChange={(event) =>
                                                                setDoctorForm((current) => ({
                                                                    ...current,
                                                                    qualification:
                                                                        event.target.value,
                                                                }))
                                                            }
                                                        />
                                                    </label>
                                                    <label className="text-sm text-fg-muted">
                                                        Registration number
                                                        <input
                                                            required
                                                            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                            value={doctorForm.registration_no}
                                                            disabled={roleLoading}
                                                            onChange={(event) =>
                                                                setDoctorForm((current) => ({
                                                                    ...current,
                                                                    registration_no:
                                                                        event.target.value,
                                                                }))
                                                            }
                                                        />
                                                    </label>
                                                    <label className="text-sm text-fg-muted">
                                                        Years of experience
                                                        <input
                                                            required
                                                            min={0}
                                                            type="number"
                                                            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                            value={doctorForm.years_experience}
                                                            disabled={roleLoading}
                                                            onChange={(event) =>
                                                                setDoctorForm((current) => ({
                                                                    ...current,
                                                                    years_experience: Number(
                                                                        event.target.value,
                                                                    ),
                                                                }))
                                                            }
                                                        />
                                                    </label>
                                                    <label className="text-sm text-fg-muted">
                                                        Consultation fee (paise)
                                                        <input
                                                            required
                                                            min={0}
                                                            type="number"
                                                            className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                            value={
                                                                doctorForm.consultation_fee_minor
                                                            }
                                                            disabled={roleLoading}
                                                            onChange={(event) =>
                                                                setDoctorForm((current) => ({
                                                                    ...current,
                                                                    consultation_fee_minor: Number(
                                                                        event.target.value,
                                                                    ),
                                                                }))
                                                            }
                                                        />
                                                    </label>
                                                </div>
                                            )}
                                    </div>
                                ) : null}
                            </div>
                        </header>

                        {sessionRole === "ADMIN" || sessionRole === "SUPER_ADMIN" ? (
                            <div className="space-y-2 pt-5" aria-live="polite">
                                {roleSuccess !== null && (
                                    <p className="rounded-lg bg-success-soft p-3 text-sm text-success-soft-fg">
                                        {roleSuccess}
                                    </p>
                                )}
                                {roleError !== null && (
                                    <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-fg">
                                        {roleError}
                                    </p>
                                )}
                            </div>
                        ) : null}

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
                                                    <th className="px-4 py-3 text-right">
                                                        Outstanding
                                                    </th>
                                                    <th className="px-4 py-3">Payments</th>
                                                    {canRecordPayment && (
                                                        <th className="px-4 py-3">Actions</th>
                                                    )}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {profile.invoices.map((invoice) => (
                                                    <Fragment key={invoice.id}>
                                                        <tr className="border-t border-line">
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
                                                            <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                                                                {formatMinorCurrencyString(
                                                                    outstandingMinor(
                                                                        invoice.total_minor,
                                                                        invoice.payments,
                                                                    ),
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
                                                            {canRecordPayment && (
                                                                <td className="px-4 py-3">
                                                                    <button
                                                                        type="button"
                                                                        className="font-medium text-primary hover:text-primary-hover disabled:opacity-60"
                                                                        disabled={
                                                                            paymentLoading ||
                                                                            invoice.status ===
                                                                                "PAID" ||
                                                                            invoice.status ===
                                                                                "CANCELLED"
                                                                        }
                                                                        onClick={() => {
                                                                            setPaymentInvoiceId(
                                                                                invoice.id,
                                                                            );
                                                                            setPaymentError(null);
                                                                        }}
                                                                    >
                                                                        Record payment
                                                                    </button>
                                                                </td>
                                                            )}
                                                        </tr>
                                                        {paymentInvoiceId === invoice.id && (
                                                            <tr className="border-t border-line bg-surface-sunken">
                                                                <td
                                                                    colSpan={
                                                                        canRecordPayment ? 7 : 6
                                                                    }
                                                                    className="px-4 py-4"
                                                                >
                                                                    <div className="grid gap-3 sm:grid-cols-4">
                                                                        <label className="text-sm text-fg-muted">
                                                                            Amount (paise)
                                                                            <input
                                                                                className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                                                inputMode="numeric"
                                                                                value={
                                                                                    paymentAmount
                                                                                }
                                                                                onChange={(event) =>
                                                                                    setPaymentAmount(
                                                                                        event.target
                                                                                            .value,
                                                                                    )
                                                                                }
                                                                            />
                                                                        </label>
                                                                        <label className="text-sm text-fg-muted">
                                                                            Method
                                                                            <select
                                                                                className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                                                value={
                                                                                    paymentMethod
                                                                                }
                                                                                onChange={(event) =>
                                                                                    setPaymentMethod(
                                                                                        event.target
                                                                                            .value as RecordPaymentRequest["method"],
                                                                                    )
                                                                                }
                                                                            >
                                                                                <option value="CASH">
                                                                                    Cash
                                                                                </option>
                                                                                <option value="CARD">
                                                                                    Card
                                                                                </option>
                                                                                <option value="UPI">
                                                                                    UPI
                                                                                </option>
                                                                            </select>
                                                                        </label>
                                                                        <label className="text-sm text-fg-muted">
                                                                            Reference
                                                                            <input
                                                                                className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-fg"
                                                                                value={
                                                                                    paymentReference
                                                                                }
                                                                                onChange={(event) =>
                                                                                    setPaymentReference(
                                                                                        event.target
                                                                                            .value,
                                                                                    )
                                                                                }
                                                                            />
                                                                        </label>
                                                                        <div className="flex items-end gap-2">
                                                                            <button
                                                                                type="button"
                                                                                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-fg disabled:opacity-60"
                                                                                disabled={
                                                                                    paymentLoading
                                                                                }
                                                                                onClick={() =>
                                                                                    void submitPayment(
                                                                                        invoice.id,
                                                                                    )
                                                                                }
                                                                            >
                                                                                {paymentLoading
                                                                                    ? "Saving..."
                                                                                    : "Save payment"}
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                className="rounded-lg border border-line px-3 py-2 text-sm text-fg"
                                                                                onClick={() =>
                                                                                    setPaymentInvoiceId(
                                                                                        null,
                                                                                    )
                                                                                }
                                                                            >
                                                                                Cancel
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    {paymentError !== null && (
                                                                        <p className="mt-2 text-sm text-danger-soft-fg">
                                                                            {paymentError}
                                                                        </p>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </Fragment>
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
