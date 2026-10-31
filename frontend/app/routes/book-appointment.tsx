import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { type DirectoryDoctor, departmentOptions, fetchDoctor, fetchDoctors } from "../lib/doctors";
import { formatMinorCurrencyString, initials } from "../lib/format";
import { upcomingSlots } from "../lib/scheduling";
import type { Route } from "./+types/book-appointment";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Book an appointment | HMS" },
        { name: "description", content: "Start booking an appointment with an HMS doctor." },
    ];
}

type Step = 1 | 2 | 3 | 4;

function Arrow() {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="size-[18px]"
            aria-hidden="true"
        >
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

const stepLabels: Record<Step, string> = {
    1: "Department",
    2: "Doctor",
    3: "Slot",
    4: "Confirm",
};

function Stepper({ step }: { step: Step }) {
    return (
        <ol className="flex items-center gap-2" aria-label="Booking progress">
            {([1, 2, 3, 4] as Step[]).map((value, index) => (
                <li key={value} className="flex items-center gap-2">
                    <span
                        className={`flex size-7 items-center justify-center rounded-full text-xs font-semibold ${
                            value <= step
                                ? "bg-primary text-primary-fg"
                                : "bg-surface-sunken text-fg-subtle"
                        }`}
                        aria-current={value === step ? "step" : undefined}
                    >
                        {value}
                    </span>
                    <span
                        className={`hidden text-sm sm:inline ${
                            value === step ? "font-medium text-fg" : "text-fg-subtle"
                        }`}
                    >
                        {stepLabels[value]}
                    </span>
                    {index < 3 && <span className="h-px w-6 bg-line sm:w-10" aria-hidden="true" />}
                </li>
            ))}
        </ol>
    );
}

export default function BookAppointment() {
    const [searchParams] = useSearchParams();
    const preselectedDoctorId = searchParams.get("doctor");
    const [directory, setDirectory] = useState<Awaited<ReturnType<typeof fetchDoctors>> | null>(
        null,
    );
    const [doctorDetails, setDoctorDetails] = useState<Awaited<
        ReturnType<typeof fetchDoctor>
    > | null>(null);
    const preselectedDoctor = directory?.doctors.find(
        (doctor) => String(doctor.id) === preselectedDoctorId && doctor.status === "ACTIVE",
    );

    useEffect(() => {
        void fetchDoctors(new URLSearchParams({ page: "1", pageSize: "100" })).then(setDirectory);
    }, []);

    useEffect(() => {
        if (preselectedDoctorId !== null) {
            void fetchDoctor(preselectedDoctorId).then(setDoctorDetails);
        }
    }, [preselectedDoctorId]);

    const [step, setStep] = useState<Step>(preselectedDoctor ? 2 : 1);
    const [departmentId, setDepartmentId] = useState<number | null>(
        preselectedDoctor?.department_id ?? null,
    );
    const [specialisationId, setSpecialisationId] = useState<number | null>(
        preselectedDoctor?.specialisation_id ?? null,
    );
    const [doctor, setDoctor] = useState<DirectoryDoctor | null>(preselectedDoctor ?? null);
    const [isoDate, setIsoDate] = useState<string | null>(null);
    const [time, setTime] = useState<string | null>(null);
    const [reason, setReason] = useState("");

    const specialisationsInDepartment = useMemo(
        () =>
            (directory?.specialisations ?? []).filter(
                (specialisation) => specialisation.department_id === departmentId,
            ),
        [directory?.specialisations, departmentId],
    );

    const availableDoctors = useMemo(
        () =>
            (directory?.doctors ?? []).filter(
                (candidate) =>
                    candidate.status === "ACTIVE" &&
                    (specialisationId ? candidate.specialisation_id === specialisationId : true),
            ),
        [directory?.doctors, specialisationId],
    );
    const departments = departmentOptions(directory?.specialisations ?? []);

    const days = useMemo(() => {
        if (!doctor) {
            return [];
        }
        if (doctorDetails === null) {
            return [];
        }
        return upcomingSlots(
            doctorDetails.availability,
            doctorDetails.leave.find(
                (leave) =>
                    leave.start_date <= new Date().toISOString().slice(0, 10) &&
                    leave.end_date >= new Date().toISOString().slice(0, 10),
            ),
        );
    }, [doctor, doctorDetails]);

    const selectedDay = days.find((day) => day.isoDate === isoDate) ?? days[0] ?? null;

    const canConfirm = Boolean(doctor && selectedDay && time && reason.trim().length >= 5);

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                    Book an appointment
                </p>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                    Let's find you a slot.
                </h1>
                <p className="mt-4 text-sm leading-6 text-fg-muted">
                    Pick a department, a doctor, and a time that works. You'll get a summary to
                    confirm before anything is booked.
                </p>

                <div className="mt-8">
                    <Stepper step={step} />
                </div>

                {step === 1 && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-sm font-semibold text-fg">Choose a department</h2>
                        <div className="mt-4 grid gap-3 sm:grid-cols-2">
                            {departments.map((department) => (
                                <button
                                    type="button"
                                    key={department.id}
                                    onClick={() => {
                                        setDepartmentId(department.id);
                                        setSpecialisationId(null);
                                    }}
                                    className={`rounded-lg border p-4 text-left transition-colors ${
                                        departmentId === department.id
                                            ? "border-primary-line bg-primary-soft"
                                            : "border-line-strong bg-surface hover:bg-surface-hover"
                                    }`}
                                >
                                    <p className="text-sm font-medium text-fg">{department.name}</p>
                                    <p className="mt-1 text-xs text-fg-muted">
                                        Browse available doctors in this department.
                                    </p>
                                </button>
                            ))}
                        </div>

                        {departmentId !== null && (
                            <div className="mt-6 space-y-1.5">
                                <label
                                    className="text-sm font-medium text-fg"
                                    htmlFor="specialisation"
                                >
                                    Specialisation
                                </label>
                                <select
                                    id="specialisation"
                                    className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg shadow-xs sm:w-72"
                                    value={specialisationId ?? ""}
                                    onChange={(event) =>
                                        setSpecialisationId(
                                            event.target.value ? Number(event.target.value) : null,
                                        )
                                    }
                                >
                                    <option value="">Any specialisation</option>
                                    {specialisationsInDepartment.map((specialisation) => (
                                        <option key={specialisation.id} value={specialisation.id}>
                                            {specialisation.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        <div className="mt-6 flex justify-end">
                            <button
                                type="button"
                                disabled={departmentId === null}
                                onClick={() => setStep(2)}
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                Continue <Arrow />
                            </button>
                        </div>
                    </section>
                )}

                {step === 2 && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-sm font-semibold text-fg">Choose a doctor</h2>
                        {availableDoctors.length === 0 ? (
                            <p className="mt-4 text-sm text-fg-muted">
                                No doctors are currently accepting patients in this specialisation.
                                Try another department.
                            </p>
                        ) : (
                            <div className="mt-4 space-y-3">
                                {availableDoctors.map((candidate) => (
                                    <button
                                        type="button"
                                        key={candidate.id}
                                        onClick={() => {
                                            setDoctor(candidate);
                                            void fetchDoctor(String(candidate.id)).then(
                                                setDoctorDetails,
                                            );
                                        }}
                                        className={`flex w-full items-center justify-between gap-4 rounded-lg border p-4 text-left transition-colors ${
                                            doctor?.id === candidate.id
                                                ? "border-primary-line bg-primary-soft"
                                                : "border-line-strong bg-surface hover:bg-surface-hover"
                                        }`}
                                    >
                                        <div className="flex items-center gap-3">
                                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-medium text-primary-soft-fg">
                                                {initials(candidate.name)}
                                            </span>
                                            <div>
                                                <p className="text-sm font-medium text-fg">
                                                    {candidate.name}
                                                </p>
                                                <p className="text-xs text-fg-muted">
                                                    {candidate.years_experience} years experience
                                                </p>
                                            </div>
                                        </div>
                                        <p className="tabular-nums text-sm text-fg">
                                            {formatMinorCurrencyString(
                                                candidate.consultation_fee_minor,
                                            )}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        )}

                        <div className="mt-6 flex justify-between">
                            <button
                                type="button"
                                onClick={() => setStep(1)}
                                className="inline-flex h-10 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                            >
                                Back
                            </button>
                            <button
                                type="button"
                                disabled={!doctor}
                                onClick={() => setStep(3)}
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                Continue <Arrow />
                            </button>
                        </div>
                    </section>
                )}

                {step === 3 && doctor && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-sm font-semibold text-fg">
                            Choose a date and time with {doctor.name}
                        </h2>

                        {days.length === 0 ? (
                            <p className="mt-4 text-sm text-fg-muted">
                                No upcoming slots on file for this doctor right now.
                            </p>
                        ) : (
                            <>
                                <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                                    {days.map((day) => (
                                        <button
                                            type="button"
                                            key={day.isoDate}
                                            onClick={() => {
                                                setIsoDate(day.isoDate);
                                                setTime(null);
                                            }}
                                            className={`flex shrink-0 flex-col items-center rounded-lg border px-4 py-2 text-sm transition-colors ${
                                                (selectedDay?.isoDate ?? days[0]?.isoDate) ===
                                                day.isoDate
                                                    ? "border-primary-line bg-primary-soft text-primary-soft-fg"
                                                    : "border-line-strong bg-surface text-fg hover:bg-surface-hover"
                                            }`}
                                        >
                                            <span className="text-xs">{day.weekdayLabel}</span>
                                            <span className="font-medium">{day.dateLabel}</span>
                                        </button>
                                    ))}
                                </div>

                                {selectedDay && (
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        {selectedDay.slots.map((slot) => (
                                            <button
                                                type="button"
                                                key={slot}
                                                onClick={() => setTime(slot)}
                                                className={`h-9 rounded-lg border px-3 font-mono text-xs transition-colors ${
                                                    time === slot
                                                        ? "border-primary-line bg-primary-soft text-primary-soft-fg"
                                                        : "border-line-strong bg-surface text-fg hover:bg-surface-hover"
                                                }`}
                                            >
                                                {slot}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}

                        <div className="mt-6 space-y-1.5">
                            <label className="text-sm font-medium text-fg" htmlFor="reason">
                                Reason for visit
                            </label>
                            <textarea
                                id="reason"
                                className="min-h-24 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg shadow-xs placeholder:text-fg-subtle"
                                placeholder="Briefly describe what you'd like to see the doctor about"
                                value={reason}
                                onChange={(event) => setReason(event.target.value)}
                            />
                        </div>

                        <div className="mt-6 flex justify-between">
                            <button
                                type="button"
                                onClick={() => setStep(2)}
                                className="inline-flex h-10 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                            >
                                Back
                            </button>
                            <button
                                type="button"
                                disabled={!canConfirm}
                                onClick={() => setStep(4)}
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                Review <Arrow />
                            </button>
                        </div>
                    </section>
                )}

                {step === 4 && doctor && selectedDay && time && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <div className="flex gap-3 rounded-xl border border-success-line bg-success-soft p-4 text-sm text-success-soft-fg">
                            <svg
                                className="mt-0.5 size-4.5 shrink-0"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.75"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <circle cx="12" cy="12" r="9" />
                                <path d="m8.5 12.5 2.5 2.5 4.5-5" />
                            </svg>
                            <p>
                                This is a preview of your booking. The scheduling API isn't
                                connected yet, so nothing has actually been reserved.
                            </p>
                        </div>

                        <dl className="mt-6 space-y-3 text-sm">
                            <div className="flex justify-between border-b border-line pb-3">
                                <dt className="text-fg-muted">Doctor</dt>
                                <dd className="font-medium text-fg">{doctor.name}</dd>
                            </div>
                            <div className="flex justify-between border-b border-line pb-3">
                                <dt className="text-fg-muted">Date and time</dt>
                                <dd className="font-mono text-fg">
                                    {selectedDay.dateLabel}, {time}
                                </dd>
                            </div>
                            <div className="flex justify-between border-b border-line pb-3">
                                <dt className="text-fg-muted">Consultation fee</dt>
                                <dd className="tabular-nums text-fg">
                                    {formatMinorCurrencyString(doctor.consultation_fee_minor)}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-4">
                                <dt className="shrink-0 text-fg-muted">Reason</dt>
                                <dd className="text-right text-fg">{reason}</dd>
                            </div>
                        </dl>

                        <div className="mt-6 flex flex-wrap justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => setStep(3)}
                                className="inline-flex h-10 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                            >
                                Back
                            </button>
                            <Link
                                to="/doctors"
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover"
                            >
                                Done <Arrow />
                            </Link>
                        </div>
                    </section>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
