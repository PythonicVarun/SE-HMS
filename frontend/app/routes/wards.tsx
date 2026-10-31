import type {
    BedStatus,
    CreateAdmissionRequest,
    CreateBedRequest,
    CreateWardRequest,
    WardListResponse,
} from "@hms/shared";
import { type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import {
    createAdmission,
    createBed,
    createWard,
    dischargeAdmission,
    fetchWards,
    updateBed,
    WardApiError,
} from "../lib/wards";
import type { Route } from "./+types/wards";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Wards and beds | HMS" }];
}

const isAdmin = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";
const canAdmit = (role: string): boolean => role === "DOCTOR" || role === "RECEPTIONIST";

const bedStyles: Record<BedStatus, string> = {
    AVAILABLE: "border-success-line bg-success-soft text-success-soft-fg",
    OCCUPIED: "border-danger-line bg-danger-soft text-danger-soft-fg",
    MAINTENANCE: "border-warning-line bg-warning-soft text-warning-soft-fg",
};

const bedLabels: Record<BedStatus, string> = {
    AVAILABLE: "Available",
    OCCUPIED: "Occupied",
    MAINTENANCE: "Maintenance",
};

function Field({
    label,
    value,
    onChange,
    type = "text",
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    type?: string;
}): JSX.Element {
    return (
        <label className="space-y-1.5">
            <span className="text-sm font-medium text-fg">{label}</span>
            <input
                required
                type={type}
                value={value}
                onChange={(event) => onChange(event.target.value)}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
            />
        </label>
    );
}

export default function Wards(): JSX.Element {
    const navigate = useNavigate();
    const [session] = useState(() => getSession());
    const [wards, setWards] = useState<WardListResponse>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [wardForm, setWardForm] = useState<CreateWardRequest>({ name: "", type: "", floor: 1 });
    const [bedWardId, setBedWardId] = useState("");
    const [bedForm, setBedForm] = useState<CreateBedRequest>({ number: "", daily_charge_minor: 0 });
    const [admissionForm, setAdmissionForm] = useState<CreateAdmissionRequest>({
        patient_id: 0,
        bed_id: 0,
        attending_doctor_id: 0,
    });
    const [dischargeForm, setDischargeForm] = useState({
        admissionId: "",
        encounterId: "",
        summary: "",
    });

    const load = useCallback(async (): Promise<void> => {
        try {
            setError(null);
            setWards(await fetchWards());
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to load ward occupancy.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (session === null) {
            navigate("/login", { replace: true });
            return;
        }
        if (!["ADMIN", "SUPER_ADMIN", "DOCTOR", "RECEPTIONIST"].includes(session.role)) {
            navigate("/dashboard", { replace: true });
            return;
        }
        void load();
        const interval = window.setInterval(() => void load(), 15000);
        return () => window.clearInterval(interval);
    }, [load, navigate, session]);

    const run = async (operation: () => Promise<unknown>, success: string): Promise<void> => {
        try {
            setError(null);
            await operation();
            setNotice(success);
            await load();
        } catch (caught: unknown) {
            setNotice(null);
            setError(
                caught instanceof WardApiError && caught.code === "BED_NOT_AVAILABLE"
                    ? "That bed is no longer available. Refresh the occupancy view and choose another bed."
                    : caught instanceof Error
                      ? caught.message
                      : "The request could not be completed.",
            );
        }
    };

    if (
        session === null ||
        !["ADMIN", "SUPER_ADMIN", "DOCTOR", "RECEPTIONIST"].includes(session.role)
    ) {
        return <div className="min-h-screen bg-canvas" />;
    }

    const totals = wards.reduce(
        (result, ward) => {
            for (const bed of ward.beds ?? []) {
                result.total += 1;
                if (bed.status === "AVAILABLE") result.available += 1;
                if (bed.status === "OCCUPIED") result.occupied += 1;
                if (bed.status === "MAINTENANCE") result.maintenance += 1;
            }
            return result;
        },
        { total: 0, available: 0, occupied: 0, maintenance: 0 },
    );

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-sm font-medium text-primary">In-patient care</p>
                        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                            Wards and beds
                        </h1>
                        <p className="mt-2 text-sm text-fg-muted">
                            Live occupancy refreshes every 15 seconds. Status is also labelled in
                            text.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => void load()}
                        className="rounded-lg border border-line-strong px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover"
                    >
                        Refresh now
                    </button>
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

                <section className="mt-6 grid gap-3 sm:grid-cols-4" aria-label="Occupancy summary">
                    {[
                        ["Total beds", totals.total, "text-fg"],
                        ["Available", totals.available, "text-success-soft-fg"],
                        ["Occupied", totals.occupied, "text-danger-soft-fg"],
                        ["Maintenance", totals.maintenance, "text-warning-soft-fg"],
                    ].map(([label, value, colour]) => (
                        <div
                            key={label}
                            className="rounded-xl border border-line bg-surface p-4 shadow-xs"
                        >
                            <p className="text-sm text-fg-muted">{label}</p>
                            <p className={`mt-1 text-2xl font-semibold tabular-nums ${colour}`}>
                                {value}
                            </p>
                        </div>
                    ))}
                </section>

                {isAdmin(session.role) && (
                    <section
                        className="mt-6 grid gap-4 rounded-xl border border-line bg-surface p-5 md:grid-cols-2"
                        aria-label="Ward management"
                    >
                        <form
                            className="space-y-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void run(() => createWard(wardForm), "Ward created.");
                            }}
                        >
                            <h2 className="font-semibold text-fg">Add ward</h2>
                            <Field
                                label="Ward name"
                                value={wardForm.name}
                                onChange={(name) => setWardForm({ ...wardForm, name })}
                            />
                            <Field
                                label="Type"
                                value={wardForm.type}
                                onChange={(type) => setWardForm({ ...wardForm, type })}
                            />
                            <Field
                                label="Floor"
                                type="number"
                                value={String(wardForm.floor)}
                                onChange={(floor) =>
                                    setWardForm({ ...wardForm, floor: Number(floor) })
                                }
                            />
                            <button
                                type="submit"
                                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                            >
                                Create ward
                            </button>
                        </form>
                        <form
                            className="space-y-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void run(
                                    () => createBed(Number(bedWardId), bedForm),
                                    "Bed created.",
                                );
                            }}
                        >
                            <h2 className="font-semibold text-fg">Add bed</h2>
                            <label className="space-y-1.5">
                                <span className="text-sm font-medium text-fg">Ward</span>
                                <select
                                    required
                                    value={bedWardId}
                                    onChange={(event) => setBedWardId(event.target.value)}
                                    className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                                >
                                    <option value="">Select a ward</option>
                                    {wards.map((ward) => (
                                        <option key={ward.id} value={ward.id}>
                                            {ward.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <Field
                                label="Bed number"
                                value={bedForm.number}
                                onChange={(number) => setBedForm({ ...bedForm, number })}
                            />
                            <Field
                                label="Daily charge (minor units)"
                                type="number"
                                value={String(bedForm.daily_charge_minor ?? 0)}
                                onChange={(charge) =>
                                    setBedForm({ ...bedForm, daily_charge_minor: Number(charge) })
                                }
                            />
                            <button
                                type="submit"
                                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                            >
                                Create bed
                            </button>
                        </form>
                    </section>
                )}

                {canAdmit(session.role) && (
                    <section
                        className="mt-6 grid gap-4 rounded-xl border border-line bg-surface p-5 md:grid-cols-2"
                        aria-label="Admission and discharge"
                    >
                        <form
                            className="space-y-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void run(
                                    () => createAdmission(admissionForm),
                                    "Patient admitted and bed marked occupied.",
                                );
                            }}
                        >
                            <h2 className="font-semibold text-fg">Admit patient</h2>
                            <p className="text-sm text-fg-muted">
                                Use the patient, available bed, and attending doctor IDs from the
                                clinical record.
                            </p>
                            <Field
                                label="Patient ID"
                                type="number"
                                value={String(admissionForm.patient_id || "")}
                                onChange={(value) =>
                                    setAdmissionForm({
                                        ...admissionForm,
                                        patient_id: Number(value),
                                    })
                                }
                            />
                            <Field
                                label="Available bed ID"
                                type="number"
                                value={String(admissionForm.bed_id || "")}
                                onChange={(value) =>
                                    setAdmissionForm({ ...admissionForm, bed_id: Number(value) })
                                }
                            />
                            <Field
                                label="Attending doctor ID"
                                type="number"
                                value={String(admissionForm.attending_doctor_id || "")}
                                onChange={(value) =>
                                    setAdmissionForm({
                                        ...admissionForm,
                                        attending_doctor_id: Number(value),
                                    })
                                }
                            />
                            <button
                                type="submit"
                                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                            >
                                Admit patient
                            </button>
                        </form>
                        <form
                            className="space-y-3"
                            onSubmit={(event) => {
                                event.preventDefault();
                                void run(
                                    () =>
                                        dischargeAdmission(Number(dischargeForm.admissionId), {
                                            encounter_id: Number(dischargeForm.encounterId),
                                            discharge_summary: dischargeForm.summary,
                                        }),
                                    "Patient discharged and bed released.",
                                );
                            }}
                        >
                            <h2 className="font-semibold text-fg">Discharge patient</h2>
                            <Field
                                label="Admission ID"
                                type="number"
                                value={dischargeForm.admissionId}
                                onChange={(admissionId) =>
                                    setDischargeForm({ ...dischargeForm, admissionId })
                                }
                            />
                            <Field
                                label="Encounter ID"
                                type="number"
                                value={dischargeForm.encounterId}
                                onChange={(encounterId) =>
                                    setDischargeForm({ ...dischargeForm, encounterId })
                                }
                            />
                            <label className="space-y-1.5">
                                <span className="text-sm font-medium text-fg">
                                    Discharge summary
                                </span>
                                <textarea
                                    required
                                    value={dischargeForm.summary}
                                    onChange={(event) =>
                                        setDischargeForm({
                                            ...dischargeForm,
                                            summary: event.target.value,
                                        })
                                    }
                                    className="min-h-20 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                                />
                            </label>
                            <button
                                type="submit"
                                className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                            >
                                Discharge patient
                            </button>
                        </form>
                    </section>
                )}

                <section className="mt-6 space-y-4" aria-label="Ward occupancy">
                    {loading ? (
                        <p className="text-sm text-fg-muted" role="status">
                            Loading live occupancy...
                        </p>
                    ) : wards.length === 0 ? (
                        <p className="rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                            No wards have been configured.
                        </p>
                    ) : (
                        wards.map((ward) => {
                            const beds = ward.beds ?? [];
                            const available = beds.filter(
                                (bed) => bed.status === "AVAILABLE",
                            ).length;
                            return (
                                <article
                                    key={ward.id}
                                    className="rounded-xl border border-line bg-surface p-5 shadow-xs"
                                >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div>
                                            <h2 className="font-semibold text-fg">{ward.name}</h2>
                                            <p className="mt-1 text-sm text-fg-muted">
                                                {ward.type} · Floor {ward.floor}
                                            </p>
                                        </div>
                                        <p className="text-sm font-medium text-fg-muted">
                                            {available} of {beds.length} beds available
                                        </p>
                                    </div>
                                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                                        {beds.map((bed) => (
                                            <div
                                                key={bed.id}
                                                className={`rounded-lg border p-3 ${bedStyles[bed.status]}`}
                                            >
                                                <p className="font-mono text-sm font-medium">
                                                    {bed.number}
                                                </p>
                                                <p className="mt-1 text-xs">
                                                    {bedLabels[bed.status]}
                                                </p>
                                                {isAdmin(session.role) &&
                                                    bed.status !== "OCCUPIED" && (
                                                        <select
                                                            aria-label={`Set ${bed.number} status`}
                                                            value={bed.status}
                                                            onChange={(event) =>
                                                                void run(
                                                                    () =>
                                                                        updateBed(bed.id, {
                                                                            status: event.target
                                                                                .value as BedStatus,
                                                                        }),
                                                                    "Bed status updated.",
                                                                )
                                                            }
                                                            className="mt-2 w-full rounded border border-current bg-transparent px-1 py-1 text-xs"
                                                        >
                                                            <option value="AVAILABLE">
                                                                Available
                                                            </option>
                                                            <option value="MAINTENANCE">
                                                                Maintenance
                                                            </option>
                                                        </select>
                                                    )}
                                            </div>
                                        ))}
                                    </div>
                                </article>
                            );
                        })
                    )}
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
