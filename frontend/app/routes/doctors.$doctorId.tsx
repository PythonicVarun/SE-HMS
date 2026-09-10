import { Link, useParams } from "react-router";

import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import {
    dayOfWeekLabel,
    formatDate,
    formatMinorCurrency,
    initials,
} from "../lib/format";
import {
    activeLeaveForDoctor,
    availabilityForDoctor,
    departmentForDoctor,
    doctors,
    specialisationById,
} from "../lib/placeholder-data";
import type { Route } from "./+types/doctors.$doctorId";

export function meta({ params }: Route.MetaArgs) {
    const doctor = doctors.find(
        (candidate) => String(candidate.id) === params.doctorId,
    );

    return [
        {
            title: doctor
                ? `${doctor.name} | HMS`
                : "Doctor not found | HMS",
        },
        {
            name: "description",
            content: doctor
                ? `${doctor.name}, ${specialisationById(doctor.specialisationId)?.name ?? ""} at HMS.`
                : "This doctor profile could not be found.",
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
            <path
                d="M5 12h14M13 6l6 6-6 6"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

function statusBadge(status: (typeof doctors)[number]["status"]) {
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
                <p className="text-sm font-medium text-fg">
                    Doctor not found
                </p>

                <p className="mt-1 text-sm text-fg-muted">
                    This profile may have moved. Try the doctor directory
                    instead.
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

export default function DoctorProfile() {
    const params = useParams();

    const doctor = doctors.find(
        (candidate) => String(candidate.id) === params.doctorId,
    );

    if (!doctor) {
        return <NotFound />;
    }

    const specialisation = specialisationById(doctor.specialisationId);
    const department = departmentForDoctor(doctor);
    const availability = availabilityForDoctor(doctor.id);
    const leave = activeLeaveForDoctor(doctor.id);
    const canBook = doctor.status === "ACTIVE";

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

                                    <p className="text-sm text-fg-muted">
                                        {specialisation?.name}
                                    </p>

                                    <p className="text-xs text-fg-subtle">
                                        {department?.name}
                                    </p>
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
                                    On leave from{" "}
                                    {formatDate(leave.startDate)} to{" "}
                                    {formatDate(leave.endDate)} ({leave.reason}).
                                    Booking reopens after.
                                </p>
                            </div>
                        )}

                        <p className="mt-5 max-w-prose text-sm leading-6 text-fg-muted">
                            {doctor.bio}
                        </p>

                        <dl className="mt-6 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Qualification
                                </dt>

                                <dd className="mt-1 text-sm text-fg">
                                    {doctor.qualification}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Registration no.
                                </dt>

                                <dd className="mt-1 font-mono text-sm uppercase text-fg">
                                    {doctor.registrationNo}
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Experience
                                </dt>

                                <dd className="mt-1 text-sm text-fg">
                                    {doctor.yearsExperience} years
                                </dd>
                            </div>

                            <div>
                                <dt className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    Consultation fee
                                </dt>

                                <dd className="mt-1 tabular-nums text-sm text-fg">
                                    {formatMinorCurrency(
                                        doctor.consultationFeeMinor,
                                    )}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <aside className="space-y-6">
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <h2 className="text-sm font-semibold text-fg">
                                Weekly availability
                            </h2>

                            {availability.length === 0 ? (
                                <p className="mt-3 text-sm text-fg-muted">
                                    No recurring slots on file.
                                </p>
                            ) : (
                                <ul className="mt-3 space-y-2 text-sm">
                                    {availability.map((slot) => (
                                        <li
                                            key={`${slot.doctorId}-${slot.dayOfWeek}-${slot.startTime}`}
                                            className="flex items-center justify-between border-b border-line pb-2 last:border-b-0 last:pb-0"
                                        >
                                            <span className="text-fg">
                                                {dayOfWeekLabel(
                                                    slot.dayOfWeek,
                                                )}
                                            </span>

                                            <span className="font-mono text-xs text-fg-muted">
                                                {slot.startTime}–{slot.endTime}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <h2 className="text-sm font-semibold text-fg">
                                Book a visit
                            </h2>

                            <p className="mt-2 text-sm text-fg-muted">
                                {canBook
                                    ? "Pick an open slot and confirm your reason for the visit."
                                    : "This doctor isn't taking new bookings right now."}
                            </p>

                            <Link
                                to={
                                    canBook
                                        ? `/book-appointment?doctor=${doctor.id}`
                                        : "#"
                                }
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