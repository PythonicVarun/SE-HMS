```tsx
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";

import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { formatMinorCurrency, initials } from "../lib/format";
import {
    type Doctor,
    departmentForDoctor,
    departments,
    doctors,
    specialisationById,
} from "../lib/placeholder-data";
import type { Route } from "./+types/doctors";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Doctors | HMS" },
        {
            name: "description",
            content:
                "Search the HMS doctor directory by name, department and availability.",
        },
    ];
}

type SortKey = "name" | "experience" | "fee";

const sortOptions: { value: SortKey; label: string }[] = [
    { value: "name", label: "Name (A–Z)" },
    { value: "experience", label: "Experience (most first)" },
    { value: "fee", label: "Consultation fee (lowest first)" },
];

const PAGE_SIZE = 6;

function sortDoctors(list: Doctor[], sort: SortKey): Doctor[] {
    const copy = [...list];

    if (sort === "experience") {
        return copy.sort((a, b) => b.yearsExperience - a.yearsExperience);
    }

    if (sort === "fee") {
        return copy.sort(
            (a, b) =>
                a.consultationFeeMinor - b.consultationFeeMinor,
        );
    }

    return copy.sort((a, b) => a.name.localeCompare(b.name));
}

function Search() {
    return (
        <svg
            className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-fg-subtle"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.2-3.2" />
        </svg>
    );
}

function statusBadge(status: Doctor["status"]) {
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
            Not available
        </span>
    );
}

export default function Doctors() {
    const [searchParams, setSearchParams] = useSearchParams();

    const query = searchParams.get("q") ?? "";
    const departmentId = searchParams.get("department") ?? "";
    const sort = (searchParams.get("sort") as SortKey) || "name";
    const page = Math.max(
        1,
        Number.parseInt(searchParams.get("page") ?? "1", 10) || 1,
    );

    const filteredDoctors = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();

        const filtered = doctors.filter((doctor) => {
            const department = departmentForDoctor(doctor);

            const matchesSearch =
                !normalizedQuery ||
                doctor.name.toLowerCase().includes(normalizedQuery) ||
                department?.name.toLowerCase().includes(normalizedQuery);

            const matchesDepartment =
                !departmentId ||
                String(department?.id) === departmentId;

            return matchesSearch && matchesDepartment;
        });

        return sortDoctors(filtered, sort);
    }, [query, departmentId, sort]);

    const totalPages = Math.max(
        1,
        Math.ceil(filteredDoctors.length / PAGE_SIZE),
    );

    const currentPage = Math.min(page, totalPages);

    const paginatedDoctors = filteredDoctors.slice(
        (currentPage - 1) * PAGE_SIZE,
        currentPage * PAGE_SIZE,
    );

    function updateParams(
        updates: Record<string, string | null>,
    ) {
        const next = new URLSearchParams(searchParams);

        Object.entries(updates).forEach(([key, value]) => {
            if (!value) {
                next.delete(key);
            } else {
                next.set(key, value);
            }
        });

        if (updates.q !== undefined || updates.department !== undefined) {
            next.delete("page");
        }

        setSearchParams(next);
    }

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />

            <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
                <div className="max-w-2xl">
                    <p className="text-sm font-medium text-primary">
                        HMS
                    </p>

                    <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
                        Find a doctor
                    </h1>

                    <p className="mt-2 text-sm leading-6 text-fg-muted">
                        Search our doctor directory by name or department,
                        then compare experience and consultation fees.
                    </p>
                </div>

                <section
                    className="mt-8 rounded-xl border border-line bg-surface p-4 shadow-xs"
                    aria-label="Doctor directory filters"
                >
                    <div className="grid gap-3 md:grid-cols-[1fr_220px_220px]">
                        <label className="relative block">
                            <span className="sr-only">
                                Search doctors
                            </span>

                            <Search />

                            <input
                                type="search"
                                value={query}
                                onChange={(event) =>
                                    updateParams({
                                        q: event.target.value,
                                    })
                                }
                                placeholder="Search by doctor or department"
                                className="h-10 w-full rounded-lg border border-line bg-canvas pl-10 pr-3 text-sm text-fg outline-none placeholder:text-fg-subtle focus:border-primary focus:ring-2 focus:ring-primary/20"
                            />
                        </label>

                        <label>
                            <span className="sr-only">
                                Filter by department
                            </span>

                            <select
                                value={departmentId}
                                onChange={(event) =>
                                    updateParams({
                                        department:
                                            event.target.value,
                                    })
                                }
                                className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                            >
                                <option value="">
                                    All departments
                                </option>

                                {departments.map((department) => (
                                    <option
                                        key={department.id}
                                        value={String(department.id)}
                                    >
                                        {department.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            <span className="sr-only">
                                Sort doctors
                            </span>

                            <select
                                value={sort}
                                onChange={(event) =>
                                    updateParams({
                                        sort: event.target.value,
                                    })
                                }
                                className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                            >
                                {sortOptions.map((option) => (
                                    <option
                                        key={option.value}
                                        value={option.value}
                                    >
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                </section>

                <div className="mt-6 flex items-center justify-between gap-4">
                    <p className="text-sm text-fg-muted">
                        {filteredDoctors.length}{" "}
                        {filteredDoctors.length === 1
                            ? "doctor"
                            : "doctors"}{" "}
                        found
                    </p>

                    {query || departmentId ? (
                        <button
                            type="button"
                            onClick={() =>
                                setSearchParams(
                                    new URLSearchParams(),
                                )
                            }
                            className="text-sm font-medium text-primary hover:text-primary-hover"
                        >
                            Clear filters
                        </button>
                    ) : null}
                </div>

                {paginatedDoctors.length === 0 ? (
                    <section className="mt-6 rounded-xl border border-line bg-surface px-6 py-16 text-center shadow-xs">
                        <h2 className="text-base font-semibold text-fg">
                            No doctors found
                        </h2>

                        <p className="mt-1 text-sm text-fg-muted">
                            Try a different name or department.
                        </p>

                        <button
                            type="button"
                            onClick={() =>
                                setSearchParams(
                                    new URLSearchParams(),
                                )
                            }
                            className="mt-5 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover"
                        >
                            Reset search
                        </button>
                    </section>
                ) : (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {paginatedDoctors.map((doctor) => {
                            const department =
                                departmentForDoctor(doctor);

                            const specialisation =
                                specialisationById(
                                    doctor.specialisationId,
                                );

                            return (
                                <article
                                    key={doctor.id}
                                    className="flex flex-col rounded-xl border border-line bg-surface p-5 shadow-xs transition-shadow hover:shadow-sm"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3">
                                            <span
                                                className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-medium text-primary-soft-fg"
                                                title={doctor.name}
                                            >
                                                {initials(
                                                    doctor.name,
                                                )}
                                            </span>

                                            <div>
                                                <h2 className="font-semibold text-fg">
                                                    {doctor.name}
                                                </h2>

                                                <p className="mt-0.5 text-sm text-fg-muted">
                                                    {
                                                        specialisation?.name
                                                    }
                                                </p>
                                            </div>
                                        </div>

                                        {statusBadge(
                                            doctor.status,
                                        )}
                                    </div>

                                    <div className="mt-5 space-y-2 text-sm">
                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">
                                                Department
                                            </span>

                                            <span className="text-right text-fg">
                                                {
                                                    department?.name
                                                }
                                            </span>
                                        </div>

                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">
                                                Experience
                                            </span>

                                            <span className="text-fg">
                                                {
                                                    doctor.yearsExperience
                                                }{" "}
                                                years
                                            </span>
                                        </div>

                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">
                                                Consultation
                                            </span>

                                            <span className="tabular-nums text-fg">
                                                {formatMinorCurrency(
                                                    doctor.consultationFeeMinor,
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="mt-5 flex-1">
                                        <p className="line-clamp-3 text-sm leading-6 text-fg-muted">
                                            {doctor.bio}
                                        </p>
                                    </div>

                                    <Link
                                        to={`/doctors/${doctor.id}`}
                                        className="mt-5 inline-flex h-10 items-center justify-center rounded-lg border border-line bg-canvas px-4 text-sm font-medium text-fg transition-colors hover:bg-surface-sunken"
                                    >
                                        View profile
                                    </Link>
                                </article>
                            );
                        })}
                    </div>
                )}

                {totalPages > 1 && (
                    <nav
                        className="mt-8 flex items-center justify-center gap-2"
                        aria-label="Doctor directory pagination"
                    >
                        <button
                            type="button"
                            disabled={currentPage <= 1}
                            onClick={() =>
                                updateParams({
                                    page:
                                        currentPage > 2
                                            ? String(
                                                  currentPage - 1,
                                              )
                                            : null,
                                })
                            }
                            className="h-9 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-fg transition-colors hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-40"
                        >
                            Previous
                        </button>

                        <span className="px-3 text-sm text-fg-muted">
                            Page {currentPage} of {totalPages}
                        </span>

                        <button
                            type="button"
                            disabled={currentPage >= totalPages}
                            onClick={() =>
                                updateParams({
                                    page: String(
                                        currentPage + 1,
                                    ),
                                })
                            }
                            className="h-9 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-fg transition-colors hover:bg-surface-sunken disabled:pointer-events-none disabled:opacity-40"
                        >
                            Next
                        </button>
                    </nav>
                )}
            </main>

            <SiteFooter />
        </div>
    );
}
```
