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
            content: "Search the HMS doctor directory by name, department and availability.",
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
        return copy.sort((a, b) => a.consultationFeeMinor - b.consultationFeeMinor);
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
    const departmentFilter = searchParams.get("department") ?? "all";
    const sort: SortKey = (searchParams.get("sort") as SortKey) || "name";
    const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);

    const filtered = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();
        const matches = doctors.filter((doctor) => {
            const specialisation = specialisationById(doctor.specialisationId);
            const department = departmentForDoctor(doctor);
            if (departmentFilter !== "all" && String(department?.id) !== departmentFilter) {
                return false;
            }
            if (!normalizedQuery) {
                return true;
            }
            const haystack = `${doctor.name} ${specialisation?.name ?? ""} ${
                department?.name ?? ""
            }`.toLowerCase();
            return haystack.includes(normalizedQuery);
        });
        return sortDoctors(matches, sort);
    }, [query, departmentFilter, sort]);

    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const paged = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    const updateParam = (key: string, value: string): void => {
        const next = new URLSearchParams(searchParams);
        if (value === "" || value === "all") {
            next.delete(key);
        } else {
            next.set(key, value);
        }
        if (key !== "page") {
            next.delete("page");
        }
        setSearchParams(next, { preventScrollReset: true });
    };

    const goToPage = (nextPage: number): void => {
        const next = new URLSearchParams(searchParams);
        if (nextPage <= 1) {
            next.delete("page");
        } else {
            next.set("page", String(nextPage));
        }
        setSearchParams(next, { preventScrollReset: true });
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                    Doctor directory
                </p>
                <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                    Find the right doctor for your visit.
                </h1>
                <p className="mt-4 max-w-prose text-sm leading-6 text-fg-muted">
                    Search by name or specialisation, or filter by department. Every profile shows
                    fees and weekly availability so you know what to expect before you book.
                </p>

                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <div className="relative flex-1">
                        <Search />
                        <input
                            type="search"
                            className="h-10 w-full rounded-lg border border-line-strong bg-surface pl-10 pr-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle"
                            placeholder="Search by doctor or specialisation"
                            value={query}
                            onChange={(event) => updateParam("q", event.target.value)}
                            aria-label="Search doctors"
                        />
                    </div>
                    <select
                        className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg shadow-xs sm:w-56"
                        value={departmentFilter}
                        onChange={(event) => updateParam("department", event.target.value)}
                        aria-label="Filter by department"
                    >
                        <option value="all">All departments</option>
                        {departments.map((department) => (
                            <option key={department.id} value={String(department.id)}>
                                {department.name}
                            </option>
                        ))}
                    </select>
                    <select
                        className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg shadow-xs sm:w-56"
                        value={sort}
                        onChange={(event) => updateParam("sort", event.target.value)}
                        aria-label="Sort doctors"
                    >
                        {sortOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                                {option.label}
                            </option>
                        ))}
                    </select>
                </div>

                <p className="mt-4 text-xs text-fg-subtle">
                    {filtered.length} doctor{filtered.length === 1 ? "" : "s"} found
                </p>

                {paged.length === 0 ? (
                    <div className="mt-10 flex flex-col items-center rounded-xl border border-line bg-surface p-12 text-center">
                        <svg
                            className="size-[18px] text-fg-subtle"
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
                        <p className="mt-3 text-sm font-medium text-fg">No doctors match</p>
                        <p className="mt-1 text-sm text-fg-muted">
                            Try a different search term or clear the department filter.
                        </p>
                    </div>
                ) : (
                    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {paged.map((doctor) => {
                            const specialisation = specialisationById(doctor.specialisationId);
                            const department = departmentForDoctor(doctor);
                            return (
                                <Link
                                    to={`/doctors/${doctor.id}`}
                                    key={doctor.id}
                                    className="group rounded-xl border border-line bg-surface p-5 shadow-xs transition-transform duration-150 ease-standard hover:-translate-y-1 hover:shadow-sm"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="flex items-center gap-3">
                                            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-medium text-primary-soft-fg">
                                                {initials(doctor.name)}
                                            </span>
                                            <div>
                                                <p className="text-sm font-semibold text-fg">
                                                    {doctor.name}
                                                </p>
                                                <p className="text-xs text-fg-muted">
                                                    {specialisation?.name}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="mt-4">{statusBadge(doctor.status)}</div>
                                    <dl className="mt-4 space-y-1.5 text-xs text-fg-muted">
                                        <div className="flex justify-between">
                                            <dt>Department</dt>
                                            <dd className="text-fg">{department?.name}</dd>
                                        </div>
                                        <div className="flex justify-between">
                                            <dt>Experience</dt>
                                            <dd className="text-fg">
                                                {doctor.yearsExperience} years
                                            </dd>
                                        </div>
                                        <div className="flex justify-between">
                                            <dt>Consultation fee</dt>
                                            <dd className="tabular-nums text-fg">
                                                {formatMinorCurrency(doctor.consultationFeeMinor)}
                                            </dd>
                                        </div>
                                    </dl>
                                </Link>
                            );
                        })}
                    </div>
                )}

                {pageCount > 1 && (
                    <nav
                        className="mt-8 flex items-center justify-between gap-4"
                        aria-label="Doctor directory pagination"
                    >
                        <button
                            type="button"
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
                            onClick={() => goToPage(currentPage - 1)}
                            disabled={currentPage <= 1}
                        >
                            Previous
                        </button>
                        <div className="flex items-center gap-1">
                            {Array.from({ length: pageCount }, (_, index) => index + 1).map(
                                (pageNumber) => (
                                    <button
                                        type="button"
                                        key={pageNumber}
                                        onClick={() => goToPage(pageNumber)}
                                        aria-current={
                                            pageNumber === currentPage ? "page" : undefined
                                        }
                                        className={`inline-flex size-9 items-center justify-center rounded-lg text-sm font-medium transition-colors ${
                                            pageNumber === currentPage
                                                ? "bg-primary-soft text-primary-soft-fg"
                                                : "text-fg-muted hover:bg-surface-hover hover:text-fg"
                                        }`}
                                    >
                                        {pageNumber}
                                    </button>
                                ),
                            )}
                        </div>
                        <button
                            type="button"
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
                            onClick={() => goToPage(currentPage + 1)}
                            disabled={currentPage >= pageCount}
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
