import { useEffect, useState } from "react";
import { Link } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { fetchPublicOverview } from "../lib/public-overview";
import type { Route } from "./+types/about";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "About | HMS" },
        {
            name: "description",
            content: "What HMS General Hospital is, and how the platform behind it works.",
        },
    ];
}

const values = [
    [
        "Care first",
        "Every screen exists to make a clinical decision faster or safer, never the other way round.",
    ],
    [
        "One shared record",
        "Registration, consultation, lab and billing all read from the same patient record, so nothing is re-typed or lost between teams.",
    ],
    [
        "Calm under load",
        "The system is built to stay legible on a busy shift: dense tables, clear status, no surprises.",
    ],
] as const;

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

export default function About() {
    const [overview, setOverview] = useState<Awaited<
        ReturnType<typeof fetchPublicOverview>
    > | null>(null);
    const [overviewError, setOverviewError] = useState(false);

    useEffect(() => {
        let active = true;
        void fetchPublicOverview()
            .then((response) => {
                if (active) setOverview(response);
            })
            .catch(() => {
                if (active) setOverviewError(true);
            });
        return () => {
            active = false;
        };
    }, []);

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main>
                <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
                    <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                        About HMS
                    </p>
                    <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                        A hospital run on one connected system, not a folder of spreadsheets.
                    </h1>
                    <p className="mt-4 max-w-prose text-sm leading-6 text-fg-muted">
                        HMS General Hospital brings registration, appointments, consultation,
                        pharmacy, lab work, in-patient admission and billing onto a single platform.
                        This site is a demo environment built for a software engineering course
                        project - every doctor, figure and record you see here is synthetic.
                    </p>

                    <div className="mt-10 grid gap-4 sm:grid-cols-3">
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <p className="text-2xl font-semibold tracking-tight text-fg">
                                {overview?.departments.length ?? "—"}
                            </p>
                            <p className="mt-1 text-sm text-fg-muted">Clinical departments</p>
                        </div>
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <p className="text-2xl font-semibold tracking-tight text-fg">
                                {overview?.active_doctors ?? "—"}
                            </p>
                            <p className="mt-1 text-sm text-fg-muted">Doctors on staff</p>
                        </div>
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <p className="text-2xl font-semibold tracking-tight text-fg">
                                {overview?.registered_patients.toLocaleString("en-IN") ?? "—"}
                            </p>
                            <p className="mt-1 text-sm text-fg-muted">Registered patients</p>
                        </div>
                    </div>
                </section>

                <section
                    className="border-y border-line bg-surface-sunken"
                    aria-labelledby="values-title"
                >
                    <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8">
                        <h2
                            id="values-title"
                            className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl"
                        >
                            What the platform is built around.
                        </h2>
                        <div className="mt-8 grid gap-4 sm:grid-cols-3">
                            {values.map(([title, description]) => (
                                <div
                                    className="rounded-xl border border-line bg-surface p-5 shadow-xs"
                                    key={title}
                                >
                                    <h3 className="text-sm font-semibold text-fg">{title}</h3>
                                    <p className="mt-3 text-sm leading-6 text-fg-muted">
                                        {description}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <section
                    className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
                    aria-labelledby="departments-title"
                >
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                        <div>
                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent-soft-fg">
                                Departments
                            </p>
                            <h2
                                id="departments-title"
                                className="mt-3 text-2xl font-semibold tracking-tight text-fg sm:text-3xl"
                            >
                                Where care happens.
                            </h2>
                        </div>
                        <Link
                            to="/doctors"
                            className="inline-flex h-9 w-fit items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                        >
                            Browse doctors <Arrow />
                        </Link>
                    </div>
                    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {overview?.departments.map((department) => (
                            <div
                                className="rounded-xl border border-line bg-surface p-5 shadow-xs"
                                key={department.id}
                            >
                                <h3 className="text-sm font-semibold text-fg">{department.name}</h3>
                                <p className="mt-3 text-sm leading-6 text-fg-muted">
                                    {department.description ??
                                        `${department.specialisations.length} specialisations`}
                                </p>
                            </div>
                        ))}
                        {overviewError && (
                            <p className="text-sm text-danger-soft-fg" role="status">
                                Hospital departments are unavailable right now.
                            </p>
                        )}
                        {overview !== null && overview.departments.length === 0 && (
                            <p className="text-sm text-fg-muted">
                                No departments have been added yet.
                            </p>
                        )}
                    </div>
                </section>

                <section
                    className="mx-4 mb-16 rounded-xl bg-primary px-5 py-12 text-primary-fg shadow-md sm:mx-6 sm:px-10 md:mb-24 md:py-16 lg:mx-auto lg:max-w-7xl lg:px-16"
                    aria-labelledby="about-cta-title"
                >
                    <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
                        <div className="max-w-xl">
                            <h2
                                id="about-cta-title"
                                className="text-3xl font-semibold tracking-tight"
                            >
                                Have a question before you book?
                            </h2>
                            <p className="mt-4 text-sm leading-6 text-primary-fg/80">
                                Browse doctors and book an appointment through the demo. It has no
                                staffed phone line or email inbox.
                            </p>
                        </div>
                        <Link
                            to="/contact"
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                        >
                            View contact options <Arrow />
                        </Link>
                    </div>
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
