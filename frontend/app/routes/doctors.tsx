import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import {
    type DirectoryDoctor,
    DoctorDirectoryApiError,
    departmentOptions,
    fetchDoctors,
} from "../lib/doctors";
import { formatMinorCurrencyString, initials } from "../lib/format";
import { useDebouncedValue } from "../lib/use-debounced-value";
import type { Route } from "./+types/doctors";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Doctors | HMS" },
        {
            name: "description",
            content: "Search the HMS doctor directory by name, department and availability.",
        },
    ];
}

type SortKey = "name" | "experience" | "fee";

const sortOptions: { value: SortKey; label: string }[] = [
    { value: "name", label: "Name (A-Z)" },
    { value: "experience", label: "Experience (most first)" },
    { value: "fee", label: "Consultation fee (lowest first)" },
];

const PAGE_SIZE = 6;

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
            Not available
        </span>
    );
}

export default function Doctors() {
    const [searchParams, setSearchParams] = useSearchParams();

    const query = searchParams.get("q") ?? "";
    const [searchInput, setSearchInput] = useState(query);
    const debouncedSearch = useDebouncedValue(searchInput);
    const departmentId = searchParams.get("department_id") ?? "";
    const sortParam = searchParams.get("sort") ?? "name";
    const sort: SortKey = ["name", "experience", "fee"].includes(sortParam)
        ? (sortParam as SortKey)
        : "name";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const [result, setResult] = useState<Awaited<ReturnType<typeof fetchDoctors>> | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => setSearchInput(query), [query]);
    useEffect(() => {
        if (debouncedSearch !== query) {
            const next = new URLSearchParams(searchParams);
            if (debouncedSearch) next.set("q", debouncedSearch);
            else next.delete("q");
            next.delete("page");
            setSearchParams(next);
        }
    }, [debouncedSearch, query, searchParams, setSearchParams]);

    const queryString = searchParams.toString();
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);
        const params = new URLSearchParams(queryString);
        params.set("page", String(page));
        params.set("pageSize", String(PAGE_SIZE));
        void fetchDoctors(params)
            .then((response) => {
                if (active) setResult(response);
            })
            .catch((caught: unknown) => {
                if (active) {
                    setError(
                        caught instanceof DoctorDirectoryApiError
                            ? caught.message
                            : "Unable to load the doctor directory.",
                    );
                }
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [page, queryString]);

    const totalPages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const paginatedDoctors = result?.doctors ?? [];
    const departments = departmentOptions(result?.specialisations ?? []);

    function updateParams(updates: Record<string, string | null>) {
        const next = new URLSearchParams(searchParams);

        Object.entries(updates).forEach(([key, value]) => {
            if (!value) {
                next.delete(key);
            } else {
                next.set(key, value);
            }
        });

        if (updates.q !== undefined || updates.department_id !== undefined) {
            next.delete("page");
        }

        setSearchParams(next);
    }

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />

            <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
                <div className="max-w-2xl">
                    <p className="text-sm font-medium text-primary">HMS</p>

                    <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg">
                        Find a doctor
                    </h1>

                    <p className="mt-2 text-sm leading-6 text-fg-muted">
                        Search our doctor directory by name or department, then compare experience
                        and consultation fees.
                    </p>
                </div>

                <section
                    className="mt-8 rounded-xl border border-line bg-surface p-4 shadow-xs"
                    aria-label="Doctor directory filters"
                >
                    <div className="grid gap-3 md:grid-cols-[1fr_220px_220px]">
                        <label className="relative block">
                            <span className="sr-only">Search doctors</span>

                            <Search />

                            <input
                                type="search"
                                value={searchInput}
                                onChange={(event) => setSearchInput(event.target.value)}
                                placeholder="Search by doctor or department"
                                className="h-10 w-full rounded-lg border border-line bg-canvas pl-10 pr-3 text-sm text-fg outline-none placeholder:text-fg-subtle focus:border-primary focus:ring-2 focus:ring-primary/20"
                            />
                        </label>

                        <label>
                            <span className="sr-only">Filter by department</span>

                            <select
                                value={departmentId}
                                onChange={(event) =>
                                    updateParams({
                                        department_id: event.target.value,
                                    })
                                }
                                className="h-10 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-fg outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                            >
                                <option value="">All departments</option>

                                {departments.map((department) => (
                                    <option key={department.id} value={String(department.id)}>
                                        {department.name}
                                    </option>
                                ))}
                            </select>
                        </label>

                        <label>
                            <span className="sr-only">Sort doctors</span>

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
                                    <option key={option.value} value={option.value}>
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                </section>

                <div className="mt-6 flex items-center justify-between gap-4">
                    <p className="text-sm text-fg-muted">
                        {result?.total ?? 0} {(result?.total ?? 0) === 1 ? "doctor" : "doctors"}{" "}
                        found
                    </p>

                    {query || departmentId ? (
                        <button
                            type="button"
                            onClick={() => setSearchParams(new URLSearchParams())}
                            className="text-sm font-medium text-primary hover:text-primary-hover"
                        >
                            Clear filters
                        </button>
                    ) : null}
                </div>

                {loading ? (
                    <section
                        className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
                        role="status"
                    >
                        {["one", "two", "three", "four", "five", "six"].map((key) => (
                            <div
                                key={`doctor-loading-${key}`}
                                className="h-72 animate-pulse rounded-xl bg-line"
                            />
                        ))}
                    </section>
                ) : error !== null ? (
                    <section
                        className="mt-6 rounded-xl border border-danger bg-surface px-6 py-16 text-center"
                        role="alert"
                    >
                        <h2 className="text-base font-semibold text-fg">
                            Doctor directory unavailable
                        </h2>
                        <p className="mt-1 text-sm text-fg-muted">{error}</p>
                    </section>
                ) : paginatedDoctors.length === 0 ? (
                    <section className="mt-6 rounded-xl border border-line bg-surface px-6 py-16 text-center shadow-xs">
                        <h2 className="text-base font-semibold text-fg">No doctors found</h2>

                        <p className="mt-1 text-sm text-fg-muted">
                            Try a different name or department.
                        </p>

                        <button
                            type="button"
                            onClick={() => setSearchParams(new URLSearchParams())}
                            className="mt-5 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover"
                        >
                            Reset search
                        </button>
                    </section>
                ) : (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                        {paginatedDoctors.map((doctor) => {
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
                                                {initials(doctor.name)}
                                            </span>

                                            <div>
                                                <h2 className="font-semibold text-fg">
                                                    {doctor.name}
                                                </h2>

                                                <p className="mt-0.5 text-sm text-fg-muted">
                                                    {doctor.specialisation}
                                                </p>
                                            </div>
                                        </div>

                                        {statusBadge(doctor.status)}
                                    </div>

                                    <div className="mt-5 space-y-2 text-sm">
                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">Department</span>

                                            <span className="text-right text-fg">
                                                {doctor.department}
                                            </span>
                                        </div>

                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">Experience</span>

                                            <span className="text-fg">
                                                {doctor.years_experience} years
                                            </span>
                                        </div>

                                        <div className="flex justify-between gap-4">
                                            <span className="text-fg-subtle">Consultation</span>

                                            <span className="tabular-nums text-fg">
                                                {formatMinorCurrencyString(
                                                    doctor.consultation_fee_minor,
                                                )}
                                            </span>
                                        </div>
                                    </div>

                                    {doctor.bio && (
                                        <div className="mt-5 flex-1">
                                            <p className="line-clamp-3 text-sm leading-6 text-fg-muted">
                                                {doctor.bio}
                                            </p>
                                        </div>
                                    )}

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
                                    page: currentPage > 2 ? String(currentPage - 1) : null,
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
                                    page: String(currentPage + 1),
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
