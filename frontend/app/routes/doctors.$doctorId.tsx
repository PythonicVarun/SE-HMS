import type { Slot } from "@hms/shared";
import { type JSX, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { fetchAvailableAppointmentSlots } from "../lib/appointments";
import { type DirectoryDoctor, DoctorDirectoryApiError, fetchDoctor } from "../lib/doctors";
import {
    dayOfWeekLabel,
    formatDate,
    formatDateTime,
    formatMinorCurrencyString,
    initials,
} from "../lib/format";
import { upcomingSlots } from "../lib/scheduling";
import type { Route } from "./+types/doctors.$doctorId";

export function meta({ params }: Route.MetaArgs) {
    return [
        {
            title: params.doctorId ? "Doctor profile | HMS" : "Doctor not found | HMS",
        },
        {
            name: "description",
            content: "View doctor profile, availability and consultation details at HMS.",
        },
    ];
}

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

function statusBadge(status: DirectoryDoctor["status"]) {
    if (status === "ACTIVE") {
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success-soft-fg ring-1 ring-inset ring-success-line">
                Accepting patients
            </span>
        );
    }

    if (status === "ON_LEAVE") {
        return (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning-soft-fg ring-1 ring-inset ring-warning-line">
                On leave
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-medium text-fg-subtle">
            Not currently available
        </span>
    );
}

function NotFound() {
    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />

            <main className="mx-auto flex w-full max-w-2xl flex-col items-center px-4 py-24 text-center sm:px-6">
                <p className="text-sm font-medium text-fg">Doctor not found</p>

                <p className="mt-1 text-sm text-fg-muted">
                    This profile may have moved. Try the doctor directory instead.
                </p>

                <Link
                    to="/doctors"
                    className="mt-6 inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover"
                >
                    Back to directory
                    <Arrow />
                </Link>
            </main>

            <SiteFooter />
        </div>
    );
}

export default function DoctorProfile(): JSX.Element {
    const { doctorId } = useParams();
    const [result, setResult] = useState<Awaited<ReturnType<typeof fetchDoctor>> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [nextSlot, setNextSlot] = useState<Slot | null>(null);
    const [slotLoading, setSlotLoading] = useState(false);
    const [slotError, setSlotError] = useState(false);

    useEffect(() => {
        if (doctorId === undefined) {
            return;
        }
        let active = true;
        setResult(null);
        setError(null);
        void fetchDoctor(doctorId)
            .then((response) => {
                if (active) setResult(response);
            })
            .catch((caught: unknown) => {
                if (active) {
                    setError(
                        caught instanceof DoctorDirectoryApiError
                            ? caught.message
                            : "Unable to load this doctor profile.",
                    );
                }
            });
        return () => {
            active = false;
        };
    }, [doctorId]);

    useEffect(() => {
        if (result === null || result.doctor.status !== "ACTIVE") {
            setNextSlot(null);
            setSlotLoading(false);
            return;
        }
        let active = true;
        setSlotLoading(true);
        setSlotError(false);
        const today = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
        }).format(new Date());
        const dates = [
            today,
            ...upcomingSlots(result.availability, result.leave, 6, 21).map((day) => day.isoDate),
        ];
        void Promise.all(
            dates.map((date) => fetchAvailableAppointmentSlots(result.doctor.id, date)),
        )
            .then((days) => {
                if (active) setNextSlot(days.flatMap(({ slots }) => slots)[0] ?? null);
            })
            .catch(() => {
                if (active) setSlotError(true);
            })
            .finally(() => {
                if (active) setSlotLoading(false);
            });
        return () => {
            active = false;
        };
    }, [result]);

    if (error !== null || result === null) {
        if (error !== null) {
            return <NotFound />;
        }
        return (
            <div className="min-h-screen bg-canvas text-fg">
                <SiteHeader />
                <main className="mx-auto flex w-full max-w-2xl justify-center px-4 py-24">
                    <div className="size-8 animate-pulse rounded-full bg-line" role="status" />
                </main>
                <SiteFooter />
            </div>
        );
    }

    const { doctor, availability, leave: leaves } = result;
    const leave = leaves.find(
        (candidate) =>
            candidate.start_date <= new Date().toISOString().slice(0, 10) &&
            candidate.end_date >= new Date().toISOString().slice(0, 10),
    );
    const canBook = doctor.status === "ACTIVE";

    if (!doctor) {
        return <NotFound />;
    }

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />

            <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
                <Link
                    to="/doctors"
                    className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
                >
                    <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        className="size-[18px]"
                        aria-hidden="true"
                    >
                        <path
                            d="M11 6 5 12l6 6M5 12h14"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                    </svg>
                    Doctor directory
                </Link>

                <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_0.75fr]">
                    <section className="rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex items-center gap-4">
                                <span
                                    className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-medium text-primary-soft-fg"
                                    title={doctor.name}
                                >
                                    {initials(doctor.name)}
                                </span>

                                <div>
                                    <h1 className="text-xl font-semibold tracking-tight text-fg">
                                        {doctor.name}
                                    </h1>

                                    <p className="text-sm text-fg-muted">{doctor.specialisation}</p>

                                    <p className="text-xs text-fg-subtle">{doctor.department}</p>
                                </div>
                            </div>

                            {statusBadge(doctor.status)}
                        </div>

                        {leave && (
                            <div
                                className="mt-5 flex gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-soft-fg"
                                role="status"
                            >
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
                                    <path d="M12 10v5M12 7h.01" />
                                </svg>

                                <p>
                                    On leave from {formatDate(leave.start_date)} to{" "}
                                    {formatDate(leave.end_date)}. Booking reopens after.
                                </p>
                            </div>
                        )}

                        {doctor.bio && (
                            <p className="mt-5 max-w-prose text-sm leading-6 text-fg-muted">
                                {doctor.bio}
                            </p>
                        )}

                        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Qualification
                                </dt>

                                <dd className="mt-1 text-sm text-fg">{doctor.qualification}</dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Registration no.
                                </dt>

                                <dd className="mt-1 font-mono text-sm uppercase text-fg">
                                    {doctor.registration_no}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Experience
                                </dt>

                                <dd className="mt-1 text-sm text-fg">
                                    {doctor.years_experience} years
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Consultation fee
                                </dt>

                                <dd className="mt-1 tabular-nums text-sm text-fg">
                                    {formatMinorCurrencyString(doctor.consultation_fee_minor)}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <aside className="space-y-6">
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <h2 className="text-sm font-semibold text-fg">Weekly availability</h2>

                            {availability.length === 0 ? (
                                <p className="mt-3 text-sm text-fg-muted">
                                    No recurring slots on file.
                                </p>
                            ) : (
                                <ul className="mt-3 space-y-2 text-sm">
                                    {availability.map((slot) => (
                                        <li
                                            key={`${doctor.id}-${slot.day_of_week}-${slot.start_time}`}
                                            className="flex items-center justify-between border-b border-line pb-2 last:border-b-0 last:pb-0"
                                        >
                                            <span className="text-fg">
                                                {dayOfWeekLabel(slot.day_of_week)}
                                            </span>

                                            <span className="font-mono text-xs text-fg-muted">
                                                {slot.start_time}-{slot.end_time}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <h2 className="text-sm font-semibold text-fg">Book a visit</h2>

                            <p className="mt-2 text-sm text-fg-muted">
                                {canBook
                                    ? "Pick an open slot and confirm your reason for the visit."
                                    : "This doctor isn't taking new bookings right now."}
                            </p>
                            <p className="mt-2 text-sm text-fg-muted" role="status">
                                {slotLoading
                                    ? "Checking the next available slot…"
                                    : slotError
                                      ? "Next available slot is temporarily unavailable."
                                      : nextSlot
                                        ? `Next available: ${formatDateTime(nextSlot.startsAt)}`
                                        : "No bookable slots found in the next three weeks."}
                            </p>

                            <Link
                                to={canBook ? `/book-appointment?doctor=${doctor.id}` : "#"}
                                aria-disabled={!canBook}
                                className={`mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg px-5 text-sm font-medium shadow-xs transition-colors ${
                                    canBook
                                        ? "bg-primary text-primary-fg hover:bg-primary-hover active:bg-primary-active"
                                        : "pointer-events-none bg-primary text-primary-fg opacity-50"
                                }`}
                            >
                                Book appointment
                                <Arrow />
                            </Link>
                        </div>
                    </aside>
                </div>
            </main>

            <SiteFooter />
        </div>
    );
}
