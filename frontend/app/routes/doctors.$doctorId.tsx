import { Link, useParams } from "react-router";
import { findDoctor } from "../lib/doctors";
import type { Route } from "./+types/doctors.$doctorId";

export function meta({ params }: Route.MetaArgs) {
    const doctor = findDoctor(params.doctorId);
    return [
        { title: doctor ? `${doctor.name} | HMS` : "Doctor not found | HMS" },
        {
            name: "description",
            content: doctor
                ? `${doctor.speciality} profile at HMS.`
                : "The requested doctor was not found.",
        },
    ];
}

export default function DoctorProfile() {
    const { doctorId } = useParams();
    const doctor = doctorId ? findDoctor(doctorId) : undefined;

    if (!doctor) {
        return (
            <main className="min-h-screen bg-canvas px-4 py-16 text-fg sm:px-6 lg:px-8">
                <div className="mx-auto max-w-3xl">
                    <p className="text-xs font-medium uppercase tracking-[0.16em] text-danger-soft-fg">
                        Directory error
                    </p>
                    <h1 className="mt-3 text-3xl font-semibold tracking-tight">Doctor not found</h1>
                    <p className="mt-3 text-fg-muted">
                        This profile may have moved. Return to the directory to choose another
                        doctor.
                    </p>
                    <Link
                        className="mt-6 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                        to="/doctors"
                    >
                        Return to doctor directory
                    </Link>
                </div>
            </main>
        );
    }

    return (
        <main className="min-h-screen bg-canvas px-4 py-12 text-fg sm:px-6 lg:px-8">
            <div className="mx-auto max-w-5xl">
                <Link className="text-sm text-primary-soft-fg hover:underline" to="/doctors">
                    Back to doctors
                </Link>

                <section className="mt-8 overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
                    <div className="border-b border-line bg-primary-soft px-5 py-8 sm:px-8">
                        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex items-center gap-4">
                                <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-fg">
                                    {doctor.initials}
                                </div>
                                <div>
                                    <p className="text-sm font-medium text-primary-soft-fg">
                                        {doctor.department}
                                    </p>
                                    <h1 className="mt-1 text-3xl font-semibold tracking-tight text-fg">
                                        {doctor.name}
                                    </h1>
                                    <p className="mt-1 text-fg-muted">{doctor.speciality}</p>
                                </div>
                            </div>
                            <Link
                                className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                                to="/login"
                            >
                                Sign in to book
                            </Link>
                        </div>
                    </div>

                    <div className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[1fr_280px]">
                        <div>
                            <h2 className="text-lg font-semibold text-fg">About this doctor</h2>
                            <p className="mt-3 max-w-2xl text-sm leading-7 text-fg-muted">
                                {doctor.bio}
                            </p>

                            <h2 className="mt-8 text-lg font-semibold text-fg">Qualifications</h2>
                            <p className="mt-3 text-sm text-fg-muted">{doctor.qualifications}</p>

                            <h2 className="mt-8 text-lg font-semibold text-fg">Languages</h2>
                            <div className="mt-3 flex flex-wrap gap-2">
                                {doctor.languages.map((language) => (
                                    <span
                                        key={language}
                                        className="rounded-full border border-line-strong px-3 py-1 text-sm text-fg-muted"
                                    >
                                        {language}
                                    </span>
                                ))}
                            </div>
                        </div>

                        <aside className="rounded-lg border border-line bg-surface-sunken p-5">
                            <h2 className="text-sm font-semibold text-fg">At a glance</h2>
                            <dl className="mt-4 space-y-4 text-sm">
                                <div className="flex items-baseline justify-between gap-4">
                                    <dt className="text-fg-muted">Experience</dt>
                                    <dd className="font-medium text-fg">
                                        {doctor.experience} years
                                    </dd>
                                </div>
                                <div className="flex items-baseline justify-between gap-4">
                                    <dt className="text-fg-muted">Patient rating</dt>
                                    <dd className="font-medium text-fg">
                                        {doctor.rating} / 5 ({doctor.reviewCount})
                                    </dd>
                                </div>
                                <div className="flex items-baseline justify-between gap-4">
                                    <dt className="text-fg-muted">Consultation</dt>
                                    <dd className="font-medium text-fg">Rs {doctor.fee}</dd>
                                </div>
                            </dl>

                            <div className="mt-6 border-t border-line pt-5">
                                <h3 className="text-sm font-semibold text-fg">Consulting days</h3>
                                <ul className="mt-3 space-y-2 text-sm text-fg-muted">
                                    {doctor.availability.map((day) => (
                                        <li key={day} className="flex items-center gap-2">
                                            <span
                                                className="size-1.5 rounded-full bg-success"
                                                aria-hidden="true"
                                            />
                                            {day}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </aside>
                    </div>
                </section>
            </div>
        </main>
    );
}
