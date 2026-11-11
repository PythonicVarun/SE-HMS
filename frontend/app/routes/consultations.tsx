import type {
    ConsultationDetailResponse,
    ConsultationRequest,
    ConsultationWorklistResponse,
    LabTestResponse,
    PatientClinicalHistoryResponse,
    PrescriptionItemInput,
} from "@hms/shared";
import { type FormEvent, type JSX, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession, type Session } from "../lib/auth";
import {
    appendConsultationAmendment,
    completeConsultation,
    createPrescription,
    fetchConsultation,
    fetchConsultationWorklist,
    fetchPatientClinicalHistory,
    openConsultation,
    saveConsultation,
} from "../lib/consultations";
import { formatDate, formatDateTime } from "../lib/format";
import { createConsultationLabOrder, fetchLabTests } from "../lib/lab-tests";
import type { Route } from "./+types/consultations";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Consultations | HMS" }];
}

const emptyNote = (): ConsultationRequest => ({ chiefComplaint: "" });
const noteInput = (note: ConsultationRequest): ConsultationRequest => ({
    chiefComplaint: note.chiefComplaint,
    ...(note.findings ? { findings: note.findings } : {}),
    ...(note.diagnosis ? { diagnosis: note.diagnosis } : {}),
    ...(note.advice ? { advice: note.advice } : {}),
    ...(note.followUpDate ? { followUpDate: note.followUpDate } : {}),
});
const emptyItem = (): PrescriptionItemInput & { draftId: string } => ({
    draftId: crypto.randomUUID(),
    drug_name: "",
    strength: "",
    dose: "",
    frequency: "",
    duration_days: 1,
    instructions: null,
    medicine_id: null,
});

function Field({
    label,
    value,
    onChange,
    type = "text",
    required = false,
    disabled = false,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    type?: string;
    required?: boolean;
    disabled?: boolean;
}): JSX.Element {
    return (
        <label className="block space-y-1.5">
            <span className="text-sm font-medium text-fg">{label}</span>
            <input
                type={type}
                required={required}
                disabled={disabled}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
            />
        </label>
    );
}

function NoteField({
    label,
    value,
    onChange,
    required = false,
    disabled = false,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    required?: boolean;
    disabled?: boolean;
}): JSX.Element {
    return (
        <label className="block space-y-1.5">
            <span className="text-sm font-medium text-fg">{label}</span>
            <textarea
                required={required}
                disabled={disabled}
                rows={3}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus disabled:opacity-50"
            />
        </label>
    );
}

function Prescription({ consultation }: { consultation: ConsultationDetailResponse }): JSX.Element {
    const prescription = consultation.prescription;
    return (
        <section className="prescription-sheet rounded-xl border border-line bg-surface p-6 shadow-xs">
            <div className="border-b border-line pb-4 text-center">
                <h2 className="text-xl font-semibold text-fg">HMS General Hospital</h2>
                <p className="mt-1 text-sm text-fg-muted">Prescription</p>
            </div>
            <dl className="grid gap-2 py-4 text-sm sm:grid-cols-2">
                <div>
                    <dt className="text-fg-muted">Patient</dt>
                    <dd className="font-medium text-fg">{consultation.patient_name}</dd>
                </div>
                <div>
                    <dt className="text-fg-muted">Doctor</dt>
                    <dd className="font-medium text-fg">{consultation.doctor_name}</dd>
                </div>
                <div>
                    <dt className="text-fg-muted">Registration number</dt>
                    <dd className="font-medium text-fg">{consultation.doctor_registration_no}</dd>
                </div>
                <div>
                    <dt className="text-fg-muted">Date</dt>
                    <dd className="font-medium text-fg">
                        {prescription ? formatDate(prescription.issued_at) : "—"}
                    </dd>
                </div>
            </dl>
            <h3 className="border-b border-line pb-2 text-base font-semibold text-fg">Medicines</h3>
            <ol className="divide-y divide-line">
                {prescription?.items.map((item, index) => (
                    <li key={item.id} className="py-3 text-sm text-fg">
                        <p className="font-semibold">
                            {index + 1}. {item.drug_name} · {item.strength}
                        </p>
                        <p className="mt-1 text-fg-muted">
                            {item.dose}, {item.frequency}, {item.duration_days} days
                        </p>
                        {item.instructions && (
                            <p className="mt-1 text-fg-muted">{item.instructions}</p>
                        )}
                    </li>
                ))}
            </ol>
        </section>
    );
}

function LabOrderForm({ consultationId }: { consultationId: number }): JSX.Element {
    const [tests, setTests] = useState<LabTestResponse[]>([]);
    const [selected, setSelected] = useState<number[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        void fetchLabTests()
            .then((result) => {
                if (active) setTests(result);
            })
            .catch((caught: unknown) => {
                if (active)
                    setError(
                        caught instanceof Error ? caught.message : "Unable to load lab tests.",
                    );
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, []);

    const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const order = await createConsultationLabOrder(consultationId, { test_ids: selected });
            setNotice(`Lab order #${order.id} created.`);
            setSelected([]);
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to create the lab order.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <form
            onSubmit={(event) => void submit(event)}
            className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden"
        >
            <div>
                <h2 className="font-semibold">Order lab tests</h2>
                <p className="mt-1 text-sm text-fg-muted">
                    Catalogue prices are added to the patient encounter.
                </p>
            </div>
            {error !== null && (
                <p className="text-sm text-danger-soft-fg" role="alert">
                    {error}
                </p>
            )}
            {notice !== null && (
                <p className="text-sm text-success-soft-fg" role="status">
                    {notice}
                </p>
            )}
            {loading ? (
                <p className="text-sm text-fg-muted" role="status">
                    Loading tests…
                </p>
            ) : tests.length === 0 ? (
                <p className="text-sm text-fg-muted">No active tests are available.</p>
            ) : (
                <fieldset className="space-y-2">
                    <legend className="sr-only">Select lab tests</legend>
                    {tests.map((test) => (
                        <label
                            key={test.id}
                            className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm"
                        >
                            <input
                                type="checkbox"
                                checked={selected.includes(test.id)}
                                onChange={(event) =>
                                    setSelected(
                                        event.target.checked
                                            ? [...selected, test.id]
                                            : selected.filter((id) => id !== test.id),
                                    )
                                }
                                className="mt-1 accent-primary"
                            />
                            <span className="min-w-0 flex-1">
                                <span className="font-medium">
                                    {test.name}{" "}
                                    <span className="font-mono text-xs text-fg-subtle">
                                        {test.code}
                                    </span>
                                </span>
                                <span className="block text-fg-muted">
                                    {test.sample_type}
                                    {test.reference_range
                                        ? ` · Reference: ${test.reference_range}`
                                        : ""}
                                </span>
                            </span>
                        </label>
                    ))}
                </fieldset>
            )}
            <button
                type="submit"
                disabled={busy || loading || selected.length === 0}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
            >
                {busy ? "Ordering…" : "Create lab order"}
            </button>
        </form>
    );
}

export const canAccessConsultations = (
    role: Session["role"],
    consultationId: number | null,
): boolean => role === "DOCTOR" || (role === "PATIENT" && consultationId !== null);

export default function Consultations(): JSX.Element {
    const navigate = useNavigate();
    const { consultationId: rawConsultationId } = useParams();
    const consultationId = rawConsultationId ? Number(rawConsultationId) : null;
    const [session] = useState(() => getSession());
    const [worklist, setWorklist] = useState<ConsultationWorklistResponse>([]);
    const [consultation, setConsultation] = useState<ConsultationDetailResponse | null>(null);
    const [history, setHistory] = useState<PatientClinicalHistoryResponse | null>(null);
    const [selectedAppointment, setSelectedAppointment] = useState<number | null>(null);
    const [note, setNote] = useState<ConsultationRequest>(emptyNote());
    const [items, setItems] = useState<(PrescriptionItemInput & { draftId: string })[]>([
        emptyItem(),
    ]);
    const [amendment, setAmendment] = useState("");
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const load = useCallback(async (): Promise<void> => {
        setError(null);
        try {
            if (
                consultationId !== null &&
                Number.isSafeInteger(consultationId) &&
                consultationId > 0
            ) {
                const detail = await fetchConsultation(consultationId);
                const patientHistory =
                    session?.role === "DOCTOR"
                        ? await fetchPatientClinicalHistory(consultationId)
                        : null;
                setConsultation(detail);
                setHistory(patientHistory);
                setNote({
                    chiefComplaint: detail.chief_complaint,
                    findings: detail.findings ?? "",
                    diagnosis: detail.diagnosis ?? "",
                    advice: detail.advice ?? "",
                    followUpDate: detail.follow_up_date ?? "",
                });
            } else {
                setWorklist(await fetchConsultationWorklist());
            }
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to load consultations.");
        } finally {
            setLoading(false);
        }
    }, [consultationId, session]);

    useEffect(() => {
        if (session === null) {
            navigate("/login", { replace: true });
            return;
        }
        if (!canAccessConsultations(session.role, consultationId)) {
            navigate("/dashboard", { replace: true });
            return;
        }

        void load();
    }, [consultationId, load, navigate, session]);

    const run = async (action: () => Promise<void>, success: string): Promise<void> => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await action();
            setNotice(success);
        } catch (caught: unknown) {
            setError(
                caught instanceof Error ? caught.message : "The request could not be completed.",
            );
        } finally {
            setBusy(false);
        }
    };

    const startConsultation = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        if (selectedAppointment === null) return;
        await run(async () => {
            const created = await openConsultation(selectedAppointment, noteInput(note));
            navigate(`/consultations/${created.id}`);
        }, "Consultation opened.");
    };

    const saveNote = async (): Promise<void> => {
        if (consultationId === null) return;
        await run(async () => {
            await saveConsultation(consultationId, {
                ...noteInput(note),
            });
            await load();
        }, "Consultation notes saved.");
    };

    const finishConsultation = async (): Promise<void> => {
        if (consultationId === null) return;
        await run(async () => {
            await saveConsultation(consultationId, {
                ...noteInput(note),
            });
            await completeConsultation(consultationId);
            await load();
        }, "Consultation completed.");
    };

    const addPrescription = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        if (consultationId === null) return;
        await run(async () => {
            await createPrescription(consultationId, { items });
            await load();
        }, "Prescription added.");
    };

    const addAmendment = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        if (consultationId === null) return;
        await run(async () => {
            await appendConsultationAmendment(consultationId, amendment);
            setAmendment("");
            await load();
        }, "Amendment added to the record.");
    };

    if (session === null || (session.role !== "DOCTOR" && session.role !== "PATIENT"))
        return <div className="min-h-screen bg-canvas" />;

    return (
        <div className="consultation-page flex min-h-screen flex-col bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <Link
                    to="/dashboard"
                    className="text-sm font-medium text-primary-soft-fg hover:underline print:hidden"
                >
                    ← Dashboard
                </Link>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-4 print:hidden">
                    <div>
                        <p className="text-sm font-medium text-primary">Clinical care</p>
                        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">
                            {consultation
                                ? `Consultation · ${consultation.patient_name}`
                                : "Consultation worklist"}
                        </h1>
                    </div>
                    {consultation?.prescription && (
                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
                        >
                            Print / save prescription PDF
                        </button>
                    )}
                </div>
                {error && (
                    <p
                        className="mt-5 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-soft-fg"
                        role="alert"
                    >
                        {error}
                    </p>
                )}
                {notice && (
                    <p
                        className="mt-5 rounded-lg border border-success-line bg-success-soft p-3 text-sm text-success-soft-fg"
                        role="status"
                    >
                        {notice}
                    </p>
                )}
                {loading ? (
                    <p className="mt-6 text-sm text-fg-muted" role="status">
                        Loading consultations…
                    </p>
                ) : consultation !== null && session.role === "PATIENT" ? (
                    consultation.prescription ? (
                        <div className="mx-auto mt-6 max-w-3xl">
                            <p className="mb-3 text-sm text-fg-muted print:hidden">
                                This is your prescription. Use Print / save prescription PDF to save
                                a copy.
                            </p>
                            <Prescription consultation={consultation} />
                        </div>
                    ) : (
                        <p className="mt-6 text-sm text-fg-muted">No prescription is available.</p>
                    )
                ) : consultation === null ? (
                    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
                        <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <h2 className="font-semibold">Checked-in patients</h2>
                            {worklist.length === 0 ? (
                                <p className="mt-3 text-sm text-fg-muted">
                                    No checked-in consultations are waiting.
                                </p>
                            ) : (
                                <ul className="mt-3 divide-y divide-line">
                                    {worklist.map((appointment) => (
                                        <li
                                            key={appointment.appointment_id}
                                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                                        >
                                            <div>
                                                <p className="font-medium">
                                                    {appointment.patient_name}
                                                </p>
                                                <p className="text-sm text-fg-muted">
                                                    {formatDateTime(appointment.starts_at)} ·{" "}
                                                    {appointment.status === "CHECKED_IN"
                                                        ? "Checked in"
                                                        : "In consultation"}
                                                </p>
                                            </div>
                                            {appointment.consultation_id ? (
                                                <Link
                                                    to={`/consultations/${appointment.consultation_id}`}
                                                    className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium hover:bg-surface-hover"
                                                >
                                                    Continue
                                                </Link>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setSelectedAppointment(
                                                            appointment.appointment_id,
                                                        );
                                                        setNote(emptyNote());
                                                    }}
                                                    className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
                                                >
                                                    Start consultation
                                                </button>
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                        {selectedAppointment !== null && (
                            <form
                                onSubmit={(event) => void startConsultation(event)}
                                className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs"
                            >
                                <h2 className="font-semibold">Open consultation</h2>
                                <NoteField
                                    label="Chief complaint"
                                    required
                                    value={note.chiefComplaint}
                                    onChange={(value) =>
                                        setNote({ ...note, chiefComplaint: value })
                                    }
                                />
                                <NoteField
                                    label="Examination findings"
                                    value={note.findings ?? ""}
                                    onChange={(value) => setNote({ ...note, findings: value })}
                                />
                                <NoteField
                                    label="Diagnosis"
                                    value={note.diagnosis ?? ""}
                                    onChange={(value) => setNote({ ...note, diagnosis: value })}
                                />
                                <NoteField
                                    label="Advice"
                                    value={note.advice ?? ""}
                                    onChange={(value) => setNote({ ...note, advice: value })}
                                />
                                <Field
                                    label="Optional follow-up date"
                                    type="date"
                                    value={note.followUpDate ?? ""}
                                    onChange={(value) => setNote({ ...note, followUpDate: value })}
                                />
                                <button
                                    type="submit"
                                    disabled={busy}
                                    className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                >
                                    Open and save notes
                                </button>
                            </form>
                        )}
                    </div>
                ) : (
                    <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
                        <div className="space-y-5">
                            <section className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <h2 className="font-semibold">Clinical notes</h2>
                                    <span
                                        className={`rounded-full border px-2.5 py-1 text-xs font-medium ${consultation.completed_at ? "border-success-line bg-success-soft text-success-soft-fg" : "border-primary-line bg-primary-soft text-primary-soft-fg"}`}
                                    >
                                        {consultation.completed_at ? "Completed" : "In progress"}
                                    </span>
                                </div>
                                <NoteField
                                    required
                                    label="Chief complaint"
                                    disabled={consultation.completed_at !== null}
                                    value={note.chiefComplaint}
                                    onChange={(value) =>
                                        setNote({ ...note, chiefComplaint: value })
                                    }
                                />
                                <NoteField
                                    label="Examination findings"
                                    disabled={consultation.completed_at !== null}
                                    value={note.findings ?? ""}
                                    onChange={(value) => setNote({ ...note, findings: value })}
                                />
                                <NoteField
                                    label="Diagnosis"
                                    disabled={consultation.completed_at !== null}
                                    value={note.diagnosis ?? ""}
                                    onChange={(value) => setNote({ ...note, diagnosis: value })}
                                />
                                <NoteField
                                    label="Advice"
                                    disabled={consultation.completed_at !== null}
                                    value={note.advice ?? ""}
                                    onChange={(value) => setNote({ ...note, advice: value })}
                                />
                                <Field
                                    label="Optional follow-up date"
                                    disabled={consultation.completed_at !== null}
                                    type="date"
                                    value={note.followUpDate ?? ""}
                                    onChange={(value) => setNote({ ...note, followUpDate: value })}
                                />
                                {!consultation.completed_at && (
                                    <div className="flex flex-wrap gap-2">
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void saveNote()}
                                            className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium hover:bg-surface-hover disabled:opacity-60"
                                        >
                                            Save notes
                                        </button>
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void finishConsultation()}
                                            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                        >
                                            Complete consultation
                                        </button>
                                    </div>
                                )}
                            </section>
                            {consultation.prescription ? (
                                <Prescription consultation={consultation} />
                            ) : (
                                !consultation.completed_at && (
                                    <form
                                        onSubmit={(event) => void addPrescription(event)}
                                        className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden"
                                    >
                                        <h2 className="font-semibold">Prescription</h2>
                                        {items.map((item, index) => (
                                            <fieldset
                                                key={item.draftId}
                                                className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2"
                                            >
                                                <legend className="px-1 text-sm font-medium">
                                                    Medicine {index + 1}
                                                </legend>
                                                <Field
                                                    label="Drug name"
                                                    required
                                                    value={item.drug_name}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? { ...row, drug_name: value }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Field
                                                    label="Strength"
                                                    required
                                                    value={item.strength}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? { ...row, strength: value }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Field
                                                    label="Dose"
                                                    required
                                                    value={item.dose}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? { ...row, dose: value }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Field
                                                    label="Frequency"
                                                    required
                                                    value={item.frequency}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? { ...row, frequency: value }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Field
                                                    label="Duration (days)"
                                                    required
                                                    type="number"
                                                    value={String(item.duration_days)}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? {
                                                                          ...row,
                                                                          duration_days:
                                                                              Number(value),
                                                                      }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <Field
                                                    label="Instructions (optional)"
                                                    value={item.instructions ?? ""}
                                                    onChange={(value) =>
                                                        setItems(
                                                            items.map((row, i) =>
                                                                i === index
                                                                    ? {
                                                                          ...row,
                                                                          instructions: value,
                                                                      }
                                                                    : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                {items.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            setItems(
                                                                items.filter((_, i) => i !== index),
                                                            )
                                                        }
                                                        className="justify-self-start text-sm text-danger-soft-fg underline"
                                                    >
                                                        Remove medicine
                                                    </button>
                                                )}
                                            </fieldset>
                                        ))}
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setItems([...items, emptyItem()])}
                                                className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium hover:bg-surface-hover"
                                            >
                                                Add medicine
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={busy}
                                                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                            >
                                                Save prescription
                                            </button>
                                        </div>
                                    </form>
                                )
                            )}
                            {session.role === "DOCTOR" && consultation.completed_at === null && (
                                <LabOrderForm consultationId={consultation.id} />
                            )}
                            {consultation.completed_at && (
                                <section className="rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden">
                                    <h2 className="font-semibold">Amendments</h2>
                                    {consultation.amendments.length === 0 ? (
                                        <p className="mt-2 text-sm text-fg-muted">
                                            No amendments recorded.
                                        </p>
                                    ) : (
                                        <ol className="mt-3 space-y-3">
                                            {consultation.amendments.map((entry) => (
                                                <li
                                                    key={entry.id}
                                                    className="border-l-2 border-primary-line pl-3"
                                                >
                                                    <p className="text-sm text-fg">{entry.text}</p>
                                                    <p className="mt-1 text-xs text-fg-muted">
                                                        {entry.author_name} ·{" "}
                                                        {formatDateTime(entry.created_at)}
                                                    </p>
                                                </li>
                                            ))}
                                        </ol>
                                    )}
                                    <form
                                        onSubmit={(event) => void addAmendment(event)}
                                        className="mt-4 space-y-3"
                                    >
                                        <NoteField
                                            label="Append a correction"
                                            value={amendment}
                                            onChange={setAmendment}
                                        />
                                        <button
                                            type="submit"
                                            disabled={busy}
                                            className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium hover:bg-surface-hover disabled:opacity-60"
                                        >
                                            Add amendment
                                        </button>
                                    </form>
                                </section>
                            )}
                        </div>
                        <aside className="space-y-4 rounded-xl border border-line bg-surface p-5 shadow-xs print:hidden">
                            <h2 className="font-semibold">Patient history and allergies</h2>
                            {history && (
                                <>
                                    <p className="text-sm">
                                        <span className="text-fg-muted">Allergies: </span>
                                        <span
                                            className={
                                                history.patient.allergies
                                                    ? "font-semibold text-danger-soft-fg"
                                                    : "text-fg"
                                            }
                                        >
                                            {history.patient.allergies || "None recorded"}
                                        </span>
                                    </p>
                                    <p className="text-sm">
                                        <span className="text-fg-muted">Chronic conditions: </span>
                                        {history.patient.chronic_conditions || "None recorded"}
                                    </p>
                                    <div className="border-t border-line pt-3">
                                        <h3 className="text-sm font-semibold">
                                            Previous consultations
                                        </h3>
                                        {history.consultations.filter(
                                            (item) => item.id !== consultation.id,
                                        ).length === 0 ? (
                                            <p className="mt-2 text-sm text-fg-muted">
                                                No previous consultations.
                                            </p>
                                        ) : (
                                            <ul className="mt-2 space-y-3">
                                                {history.consultations
                                                    .filter((item) => item.id !== consultation.id)
                                                    .map((item) => (
                                                        <li
                                                            key={item.id}
                                                            className="rounded-lg bg-surface-sunken p-3 text-sm"
                                                        >
                                                            <p className="font-medium">
                                                                {item.diagnosis ||
                                                                    item.chief_complaint}
                                                            </p>
                                                            <p className="mt-1 text-xs text-fg-muted">
                                                                {item.completed_at
                                                                    ? formatDate(item.completed_at)
                                                                    : formatDate(
                                                                          item.created_at,
                                                                      )}{" "}
                                                                · {item.doctor_name}
                                                            </p>
                                                            {item.prescription && (
                                                                <p className="mt-1 text-xs text-fg-muted">
                                                                    Prescribed:{" "}
                                                                    {item.prescription.items
                                                                        .map(
                                                                            (medicine) =>
                                                                                medicine.drug_name,
                                                                        )
                                                                        .join(", ")}
                                                                </p>
                                                            )}
                                                        </li>
                                                    ))}
                                            </ul>
                                        )}
                                    </div>
                                </>
                            )}
                        </aside>
                        {consultation.prescription && (
                            <div className="print:hidden sr-only">
                                Prescription is available for printing.
                            </div>
                        )}
                    </div>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
