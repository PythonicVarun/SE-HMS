import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import {
    bookAppointment,
    fetchAvailableAppointmentSlots,
    rescheduleAppointment,
} from "../lib/appointments";
import { getSession } from "../lib/auth";
import { type DirectoryDoctor, fetchDoctor, fetchDoctors } from "../lib/doctors";
import { formatMinorCurrencyString, initials } from "../lib/format";
import { fetchCurrentPatientProfile, fetchPatients } from "../lib/patients";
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

const formatHospitalTime = (value: string): string =>
    new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).format(new Date(value));

export type BookingSelection = {
    doctorSelected: boolean;
    dateSelected: boolean;
    slotSelected: boolean;
    reason: string;
};

export const getBookingValidationError = ({
    doctorSelected,
    dateSelected,
    slotSelected,
    reason,
}: BookingSelection): string | null => {
    if (!doctorSelected) return "Select a doctor before booking.";
    if (!dateSelected) return "Select a date before booking.";
    if (!slotSelected) return "Select an available time before booking.";
    if (reason.trim().length < 5) return "Enter a reason with at least 5 characters.";
    return null;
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
    const rescheduleIdValue = searchParams.get("reschedule");
    const rescheduleId =
        rescheduleIdValue !== null && /^\d+$/.test(rescheduleIdValue)
            ? Number(rescheduleIdValue)
            : null;
    const [step, setStep] = useState<Step>(1);
    const [doctors, setDoctors] = useState<DirectoryDoctor[]>([]);
    const [specialisations, setSpecialisations] = useState<
        Awaited<ReturnType<typeof fetchDoctors>>["specialisations"]
    >([]);
    const [selectedDoctor, setSelectedDoctor] = useState<DirectoryDoctor | null>(null);
    const [doctorDetail, setDoctorDetail] = useState<Awaited<
        ReturnType<typeof fetchDoctor>
    > | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [bookingError, setBookingError] = useState<string | null>(null);
    const [slotError, setSlotError] = useState<string | null>(null);
    const [availableSlotTimes, setAvailableSlotTimes] = useState<string[]>([]);
    const [loadingSlots, setLoadingSlots] = useState(false);
    const [booking, setBooking] = useState(false);
    const [appointmentId, setAppointmentId] = useState<number | null>(null);
    const [departmentId, setDepartmentId] = useState<number | null>(null);
    const [specialisationId, setSpecialisationId] = useState<number | null>(null);
    const [isoDate, setIsoDate] = useState<string | null>(null);
    const [time, setTime] = useState<string | null>(null);
    const [reason, setReason] = useState("");
    const [patientSearch, setPatientSearch] = useState("");
    const [patientMatches, setPatientMatches] = useState<
        Awaited<ReturnType<typeof fetchPatients>>["patients"]
    >([]);
    const [patientSearchBusy, setPatientSearchBusy] = useState(false);
    const [patientSearchError, setPatientSearchError] = useState<string | null>(null);
    const [selectedPatientId, setSelectedPatientId] = useState<number | null>(null);
    const isReceptionist = getSession()?.role === "RECEPTIONIST";
    const selectedPatient = patientMatches.find((patient) => patient.id === selectedPatientId);

    useEffect(() => {
        let active = true;
        void fetchDoctors(new URLSearchParams({ page: "1", pageSize: "100" }))
            .then((result) => {
                if (!active) return;
                setDoctors(result.doctors);
                setSpecialisations(result.specialisations);
                const preselected = result.doctors.find(
                    (candidate) =>
                        String(candidate.id) === preselectedDoctorId &&
                        candidate.status === "ACTIVE",
                );
                if (preselected) {
                    setSelectedDoctor(preselected);
                    setDepartmentId(preselected.department_id);
                    setSpecialisationId(preselected.specialisation_id);
                    setStep(2);
                }
            })
            .catch((caught: unknown) => {
                if (active) {
                    setLoadError(
                        caught instanceof Error
                            ? caught.message
                            : "Unable to load doctors for booking.",
                    );
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [preselectedDoctorId]);

    useEffect(() => {
        if (selectedDoctor === null) {
            setDoctorDetail(null);
            return;
        }
        let active = true;
        setDoctorDetail(null);
        void fetchDoctor(String(selectedDoctor.id))
            .then((result) => {
                if (active) setDoctorDetail(result);
            })
            .catch((caught: unknown) => {
                if (active) {
                    setLoadError(
                        caught instanceof Error
                            ? caught.message
                            : "Unable to load this doctor's schedule.",
                    );
                }
            });
        return () => {
            active = false;
        };
    }, [selectedDoctor]);

    const departments = useMemo(
        () =>
            Array.from(
                new Map(
                    specialisations.map((specialisation) => [
                        specialisation.department_id,
                        { id: specialisation.department_id, name: specialisation.department },
                    ]),
                ).values(),
            ).sort((left, right) => left.name.localeCompare(right.name)),
        [specialisations],
    );

    const specialisationsInDepartment = specialisations.filter(
        (specialisation) => specialisation.department_id === departmentId,
    );

    const availableDoctors = useMemo(
        () =>
            doctors.filter(
                (candidate) =>
                    candidate.status === "ACTIVE" &&
                    candidate.department_id === departmentId &&
                    (specialisationId === null || candidate.specialisation_id === specialisationId),
            ),
        [departmentId, doctors, specialisationId],
    );

    const days = useMemo(() => {
        if (doctorDetail === null) {
            return [];
        }
        return upcomingSlots(doctorDetail.availability, doctorDetail.leave);
    }, [doctorDetail]);

    const selectedDay = days.find((day) => day.isoDate === isoDate) ?? days[0] ?? null;
    const selectedDoctorId = selectedDoctor?.id ?? null;
    const selectedDate = selectedDay?.isoDate ?? null;

    useEffect(() => {
        if (selectedDoctorId === null || selectedDate === null) {
            setAvailableSlotTimes([]);
            return;
        }
        let active = true;
        setLoadingSlots(true);
        setSlotError(null);
        setAvailableSlotTimes([]);
        void fetchAvailableAppointmentSlots(selectedDoctorId, selectedDate)
            .then((result) => {
                if (active) {
                    setAvailableSlotTimes(
                        result.slots.map((slot) => formatHospitalTime(slot.startsAt)),
                    );
                }
            })
            .catch((caught: unknown) => {
                if (active) {
                    setSlotError(
                        caught instanceof Error
                            ? caught.message
                            : "Unable to load available appointment times.",
                    );
                }
            })
            .finally(() => {
                if (active) setLoadingSlots(false);
            });
        return () => {
            active = false;
        };
    }, [selectedDate, selectedDoctorId]);

    const canConfirm = Boolean(
        selectedDoctor &&
            selectedDay &&
            time &&
            (rescheduleId !== null || reason.trim().length >= 5),
    );

    const submitBooking = async (): Promise<void> => {
        setBookingError(null);
        const validationError = getBookingValidationError({
            doctorSelected: selectedDoctor !== null,
            dateSelected: selectedDay !== null,
            slotSelected: time !== null,
            reason: rescheduleId === null ? reason : "Rescheduled appointment",
        });
        if (validationError !== null) {
            setBookingError(validationError);
            return;
        }
        const role = getSession()?.role;
        if (role !== "PATIENT" && role !== "RECEPTIONIST") {
            setBookingError("Sign in as a patient or receptionist to book this appointment.");
            return;
        }
        if (selectedDoctor === null || selectedDay === null || time === null) return;

        setBooking(true);
        try {
            const patientId =
                role === "PATIENT"
                    ? (await fetchCurrentPatientProfile()).patient.id
                    : selectedPatientId;
            if (patientId === null || patientId === undefined) {
                throw new Error("Search for and select a patient before booking.");
            }
            const startsAt = new Date(`${selectedDay.isoDate}T${time}:00+05:30`).toISOString();
            if (rescheduleId !== null) {
                const appointment = await rescheduleAppointment(
                    rescheduleId,
                    selectedDoctor.id,
                    startsAt,
                );
                setAppointmentId(appointment.id);
            } else {
                const appointment = await bookAppointment({
                    patientId,
                    doctorId: selectedDoctor.id,
                    startsAt,
                    reason: reason.trim(),
                });
                setAppointmentId(appointment.id);
            }
        } catch (caught) {
            setBookingError(
                caught instanceof Error ? caught.message : "Unable to book this appointment.",
            );
        } finally {
            setBooking(false);
        }
    };

    const searchPatients = async (): Promise<void> => {
        const query = patientSearch.trim();
        if (query.length < 2) {
            setPatientSearchError("Enter at least two characters to search patients.");
            return;
        }
        setPatientSearchBusy(true);
        setPatientSearchError(null);
        setSelectedPatientId(null);
        try {
            const result = await fetchPatients(
                new URLSearchParams({ q: query, page: "1", pageSize: "10" }),
            );
            setPatientMatches(result.patients);
        } catch (caught: unknown) {
            setPatientSearchError(
                caught instanceof Error ? caught.message : "Unable to search patients.",
            );
        } finally {
            setPatientSearchBusy(false);
        }
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                    Book an appointment
                </p>
                <h1 className="mt-3 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                    {rescheduleId !== null
                        ? "Choose a new time for your visit."
                        : isReceptionist
                          ? "Book a patient visit."
                          : "Let's find you a slot."}
                </h1>
                <p className="mt-4 text-sm leading-6 text-fg-muted">
                    Pick a department, a doctor, and a time that works. You'll get a summary to
                    confirm before anything is {rescheduleId !== null ? "changed" : "booked"}.
                </p>

                <div className="mt-8">
                    <Stepper step={step} />
                </div>

                {step === 1 && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-sm font-semibold text-fg">Choose a department</h2>
                        {loading ? (
                            <p className="mt-4 text-sm text-fg-muted" role="status">
                                Loading departments and doctors…
                            </p>
                        ) : loadError !== null ? (
                            <p className="mt-4 text-sm text-danger-soft-fg" role="alert">
                                {loadError}
                            </p>
                        ) : departments.length === 0 ? (
                            <p className="mt-4 text-sm text-fg-muted">
                                No departments with active doctors are available for booking.
                            </p>
                        ) : (
                            <div className="mt-4 grid gap-3 sm:grid-cols-2">
                                {departments.map((department) => (
                                    <button
                                        type="button"
                                        key={department.id}
                                        onClick={() => {
                                            setDepartmentId(department.id);
                                            setSpecialisationId(null);
                                            setSelectedDoctor(null);
                                        }}
                                        className={`rounded-lg border p-4 text-left transition-colors ${
                                            departmentId === department.id
                                                ? "border-primary-line bg-primary-soft"
                                                : "border-line-strong bg-surface hover:bg-surface-hover"
                                        }`}
                                    >
                                        <p className="text-sm font-medium text-fg">
                                            {department.name}
                                        </p>
                                        <p className="mt-1 text-xs text-fg-muted">
                                            {
                                                specialisations.filter(
                                                    (specialisation) =>
                                                        specialisation.department_id ===
                                                        department.id,
                                                ).length
                                            }{" "}
                                            specialisations
                                        </p>
                                    </button>
                                ))}
                            </div>
                        )}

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
                        {loadError !== null ? (
                            <p className="mt-4 text-sm text-danger-soft-fg" role="alert">
                                {loadError}
                            </p>
                        ) : loading ? (
                            <p className="mt-4 text-sm text-fg-muted" role="status">
                                Loading doctors…
                            </p>
                        ) : availableDoctors.length === 0 ? (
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
                                            setSelectedDoctor(candidate);
                                            setIsoDate(null);
                                            setTime(null);
                                        }}
                                        className={`flex w-full items-center justify-between gap-4 rounded-lg border p-4 text-left transition-colors ${
                                            selectedDoctor?.id === candidate.id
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
                                disabled={!selectedDoctor}
                                onClick={() => setStep(3)}
                                className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                Continue <Arrow />
                            </button>
                        </div>
                    </section>
                )}

                {step === 3 && selectedDoctor && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-sm font-semibold text-fg">
                            Choose a date and time with {selectedDoctor.name}
                        </h2>

                        {loadError !== null ? (
                            <p className="mt-4 text-sm text-danger-soft-fg" role="alert">
                                {loadError}
                            </p>
                        ) : doctorDetail === null ? (
                            <p className="mt-4 text-sm text-fg-muted" role="status">
                                Loading this doctor's schedule…
                            </p>
                        ) : days.length === 0 ? (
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
                                        {availableSlotTimes.map((slot) => (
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
                                        {loadingSlots && (
                                            <p className="text-sm text-fg-muted" role="status">
                                                Checking available times…
                                            </p>
                                        )}
                                        {slotError !== null && (
                                            <p className="text-sm text-danger-soft-fg" role="alert">
                                                {slotError}
                                            </p>
                                        )}
                                        {!loadingSlots &&
                                            slotError === null &&
                                            availableSlotTimes.length === 0 && (
                                                <p className="text-sm text-fg-muted">
                                                    No appointment times are available on this date.
                                                </p>
                                            )}
                                    </div>
                                )}
                            </>
                        )}

                        {rescheduleId === null && (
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
                        )}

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

                {step === 4 && selectedDoctor && selectedDay && time && (
                    <section className="mt-8 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        {isReceptionist && appointmentId === null && (
                            <div className="mb-6 rounded-lg border border-line p-4">
                                <h2 className="font-semibold">Select patient</h2>
                                <p className="mt-1 text-sm text-fg-muted">
                                    Search by MRN, name, or phone.
                                </p>
                                <div className="mt-3 flex flex-wrap gap-2">
                                    <input
                                        value={patientSearch}
                                        onChange={(event) => setPatientSearch(event.target.value)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter") {
                                                event.preventDefault();
                                                void searchPatients();
                                            }
                                        }}
                                        aria-label="Search patients"
                                        className="h-10 min-w-48 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-sm"
                                    />
                                    <button
                                        type="button"
                                        disabled={patientSearchBusy}
                                        onClick={() => void searchPatients()}
                                        className="rounded-lg border border-line-strong px-4 py-2 text-sm font-medium disabled:opacity-60"
                                    >
                                        {patientSearchBusy ? "Searching…" : "Search"}
                                    </button>
                                </div>
                                {patientSearchError !== null && (
                                    <p className="mt-2 text-sm text-danger-soft-fg" role="alert">
                                        {patientSearchError}
                                    </p>
                                )}
                                {patientMatches.length > 0 && (
                                    <fieldset className="mt-3 space-y-2">
                                        <legend className="sr-only">Matching patients</legend>
                                        {patientMatches.map((patient) => (
                                            <label
                                                key={patient.id}
                                                className="flex cursor-pointer items-center gap-3 rounded-lg border border-line p-3 text-sm"
                                            >
                                                <input
                                                    type="radio"
                                                    name="patient"
                                                    checked={selectedPatientId === patient.id}
                                                    onChange={() =>
                                                        setSelectedPatientId(patient.id)
                                                    }
                                                />
                                                <span>
                                                    <span className="font-medium">
                                                        {patient.name}
                                                    </span>
                                                    <span className="ml-2 font-mono text-xs text-fg-subtle">
                                                        {patient.mrn}
                                                    </span>
                                                    <span className="block text-fg-muted">
                                                        {patient.phone ?? "No phone on file"}
                                                    </span>
                                                </span>
                                            </label>
                                        ))}
                                    </fieldset>
                                )}
                                {selectedPatient !== undefined && (
                                    <p
                                        className="mt-3 text-sm font-medium text-success-soft-fg"
                                        role="status"
                                    >
                                        Booking for {selectedPatient.name} · {selectedPatient.mrn}
                                    </p>
                                )}
                            </div>
                        )}
                        {appointmentId !== null ? (
                            <p
                                className="rounded-xl border border-success-line bg-success-soft p-4 text-sm text-success-soft-fg"
                                role="status"
                            >
                                Appointment #{appointmentId} is booked.
                            </p>
                        ) : (
                            <p className="rounded-xl border border-primary-line bg-primary-soft p-4 text-sm text-primary-soft-fg">
                                Review these details before confirming. The appointment is
                                {rescheduleId !== null ? " moved" : " reserved"} after you confirm.
                            </p>
                        )}

                        <dl className="mt-6 space-y-3 text-sm">
                            <div className="flex justify-between border-b border-line pb-3">
                                <dt className="text-fg-muted">Doctor</dt>
                                <dd className="font-medium text-fg">{selectedDoctor.name}</dd>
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
                                    {formatMinorCurrencyString(
                                        selectedDoctor.consultation_fee_minor,
                                    )}
                                </dd>
                            </div>
                            <div className="flex justify-between gap-4">
                                <dt className="shrink-0 text-fg-muted">Reason</dt>
                                <dd className="text-right text-fg">{reason}</dd>
                            </div>
                        </dl>

                        {bookingError !== null && (
                            <div
                                className="mt-4 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-soft-fg"
                                role="alert"
                            >
                                <p>{bookingError}</p>
                                {getSession()?.role !== "PATIENT" &&
                                    getSession()?.role !== "RECEPTIONIST" && (
                                        <Link
                                            className="mt-2 inline-flex font-medium underline"
                                            to={`/login?redirect=${encodeURIComponent(`/book-appointment?doctor=${selectedDoctor.id}`)}`}
                                        >
                                            Sign in as a patient
                                        </Link>
                                    )}
                            </div>
                        )}

                        <div className="mt-6 flex flex-wrap justify-between gap-3">
                            <button
                                type="button"
                                onClick={() => setStep(3)}
                                className="inline-flex h-10 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                            >
                                Back
                            </button>
                            {appointmentId === null ? (
                                <button
                                    type="button"
                                    disabled={
                                        booking || (isReceptionist && selectedPatientId === null)
                                    }
                                    onClick={() => void submitBooking()}
                                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                                >
                                    {booking
                                        ? rescheduleId !== null
                                            ? "Rescheduling…"
                                            : "Booking…"
                                        : rescheduleId !== null
                                          ? "Reschedule appointment"
                                          : "Book appointment"}{" "}
                                    <Arrow />
                                </button>
                            ) : (
                                <Link
                                    to="/dashboard"
                                    className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover"
                                >
                                    Go to dashboard <Arrow />
                                </Link>
                            )}
                        </div>
                    </section>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
