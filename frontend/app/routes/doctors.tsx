import { Link, useSearchParams } from "react-router";
import { departments, doctors, type Doctor } from "../lib/doctors";
import type { Route } from "./+types/doctors";

const pageSize = 6;

type SortOption = "name" | "rating" | "experience" | "fee";

const sortLabels: Record<SortOption, string> = {
    name: "Name",
    rating: "Highest rated",
    experience: "Most experience",
    fee: "Lowest consultation fee",
};

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Doctors | HMS" },
        { name: "description", content: "Find the right doctor at HMS." },
    ];
}

function compareDoctors(first: Doctor, second: Doctor, sort: SortOption): number {
    if (sort === "rating") return second.rating - first.rating;
    if (sort === "experience") return second.experience - first.experience;
    if (sort === "fee") return first.fee - second.fee;
    return first.name.localeCompare(second.name);
}

function updatePage(searchParams: URLSearchParams, page: number): URLSearchParams {
    const next = new URLSearchParams(searchParams);
    if (page <= 1) next.delete("page");
    else next.set("page", String(page));
    return next;
}

export default function Doctors() {
    const [searchParams, setSearchParams] = useSearchParams();
    const query = searchParams.get("q")?.trim() ?? "";
    const department = searchParams.get("department") ?? "";
    const sort = (searchParams.get("sort") as SortOption) || "name";
    const requestedPage = Number(searchParams.get("page") ?? "1");

    const filteredDoctors = doctors
        .filter((doctor) => {
            const searchText =
                `${doctor.name} ${doctor.speciality} ${doctor.department}`.toLowerCase();
            return (
                searchText.includes(query.toLowerCase()) &&
                (department === "" || doctor.department === department)
            );
        })
        .sort((first, second) => compareDoctors(first, second, sort));
    const pageCount = Math.max(1, Math.ceil(filteredDoctors.length / pageSize));
    const page = Math.min(Math.max(requestedPage || 1, 1), pageCount);
    const visibleDoctors = filteredDoctors.slice((page - 1) * pageSize, page * pageSize);

    const setFilter = (key: string, value: string) => {
        const next = new URLSearchParams(searchParams);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("page");
        setSearchParams(next);
    };

    const clearFilters = () => setSearchParams(new URLSearchParams());

    return (
        <main className="min-h-screen bg-canvas px-4 py-12 text-fg sm:px-6 lg:px-8">
            <div className="mx-auto max-w-6xl">
                <header className="max-w-2xl">
                    <Link className="text-sm text-primary-soft-fg hover:underline" to="/">
                        Back to home
                    </Link>
                    <p className="mt-10 text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                        HMS care team
                    </p>
                    <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
                        Find the right doctor for your visit.
                    </h1>
                    <p className="mt-4 text-sm leading-6 text-fg-muted">
                        Search by name or speciality, then compare experience, ratings, and fees.
                    </p>
                </header>

                <section
                    className="mt-10 rounded-xl border border-line bg-surface p-4 shadow-xs sm:p-5"
                    aria-label="Doctor search and filters"
                >
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_220px_auto] lg:items-end">
                        <div>
                            <label className="text-sm font-medium text-fg" htmlFor="doctor-search">
                                Search doctors
                            </label>
                            <input
                                id="doctor-search"
                                className="mt-2 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg outline-none placeholder:text-fg-subtle focus:border-focus focus:ring-2 focus:ring-focus/30"
                                placeholder="Name, speciality, or department"
                                type="search"
                                value={query}
                                onChange={(event) => setFilter("q", event.target.value)}
                            />
                        </div>
                        <div>
                            <label
                                className="text-sm font-medium text-fg"
                                htmlFor="doctor-department"
                            >
                                Department
                            </label>
                            <select
                                id="doctor-department"
                                className="mt-2 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg outline-none focus:border-focus focus:ring-2 focus:ring-focus/30"
                                value={department}
                                onChange={(event) => setFilter("department", event.target.value)}
                            >
                                <option value="">All departments</option>
                                {departments.map((name) => (
                                    <option key={name} value={name}>
                                        {name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-sm font-medium text-fg" htmlFor="doctor-sort">
                                Sort by
                            </label>
                            <select
                                id="doctor-sort"
                                className="mt-2 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg outline-none focus:border-focus focus:ring-2 focus:ring-focus/30"
                                value={sortLabels[sort] ? sort : "name"}
                                onChange={(event) => setFilter("sort", event.target.value)}
                            >
                                {Object.entries(sortLabels).map(([value, label]) => (
                                    <option key={value} value={value}>
                                        {label}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <button
                            className="h-11 rounded-lg border border-line-strong px-4 text-sm font-medium text-fg transition-colors hover:bg-surface-hover"
                            type="button"
                            onClick={clearFilters}
                        >
                            Clear filters
                        </button>
                    </div>
                </section>

                <div className="mt-8 flex items-center justify-between gap-4">
                    <p className="text-sm text-fg-muted">
                        <span className="font-medium text-fg">{filteredDoctors.length}</span>{" "}
                        {filteredDoctors.length === 1 ? "doctor" : "doctors"} available
                    </p>
                    {pageCount > 1 && (
                        <p className="text-sm text-fg-subtle">
                            Page {page} of {pageCount}
                        </p>
                    )}
                </div>

                {visibleDoctors.length > 0 ? (
                    <ul className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                        {visibleDoctors.map((doctor) => (
                            <li key={doctor.id}>
                                <article className="flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-xs transition-transform duration-150 hover:-translate-y-1 hover:shadow-sm">
                                    <div className="flex items-start justify-between gap-4">
                                        <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary-soft-fg">
                                            {doctor.initials}
                                        </div>
                                        <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success-soft-fg">
                                            Available
                                        </span>
                                    </div>
                                    <h2 className="mt-5 text-lg font-semibold text-fg">
                                        {doctor.name}
                                    </h2>
                                    <p className="mt-1 text-sm text-primary-soft-fg">
                                        {doctor.speciality}
                                    </p>
                                    <p className="mt-3 text-sm leading-6 text-fg-muted">
                                        {doctor.qualifications}
                                    </p>
                                    <div className="mt-5 flex items-center gap-4 border-t border-line pt-4 text-xs text-fg-subtle">
                                        <span>{doctor.experience} years experience</span>
                                        <span>{doctor.rating} rating</span>
                                    </div>
                                    <div className="mt-5 flex items-center justify-between gap-3">
                                        <span className="text-sm font-medium text-fg">
                                            Rs {doctor.fee} consultation
                                        </span>
                                        <Link
                                            className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg transition-colors hover:bg-primary-hover"
                                            to={`/doctors/${doctor.id}`}
                                        >
                                            View profile
                                        </Link>
                                    </div>
                                </article>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <div className="mt-4 rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center">
                        <h2 className="text-lg font-semibold text-fg">
                            No doctors match those filters.
                        </h2>
                        <p className="mt-2 text-sm text-fg-muted">
                            Try a broader search or clear the filters.
                        </p>
                        <button
                            className="mt-5 h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                            type="button"
                            onClick={clearFilters}
                        >
                            Show all doctors
                        </button>
                    </div>
                )}

                {pageCount > 1 && (
                    <nav
                        className="mt-8 flex items-center justify-center gap-2"
                        aria-label="Doctor pages"
                    >
                        <button
                            className="h-10 rounded-lg border border-line-strong px-3 text-sm text-fg disabled:cursor-not-allowed disabled:opacity-40"
                            type="button"
                            disabled={page === 1}
                            onClick={() => setSearchParams(updatePage(searchParams, page - 1))}
                        >
                            Previous
                        </button>
                        {Array.from({ length: pageCount }, (_, index) => index + 1).map(
                            (pageNumber) => (
                                <button
                                    key={pageNumber}
                                    className={`size-10 rounded-lg text-sm font-medium ${
                                        pageNumber === page
                                            ? "bg-primary text-primary-fg"
                                            : "border border-line-strong text-fg hover:bg-surface-hover"
                                    }`}
                                    type="button"
                                    aria-current={pageNumber === page ? "page" : undefined}
                                    onClick={() =>
                                        setSearchParams(updatePage(searchParams, pageNumber))
                                    }
                                >
                                    {pageNumber}
                                </button>
                            ),
                        )}
                        <button
                            className="h-10 rounded-lg border border-line-strong px-3 text-sm text-fg disabled:cursor-not-allowed disabled:opacity-40"
                            type="button"
                            disabled={page === pageCount}
                            onClick={() => setSearchParams(updatePage(searchParams, page + 1))}
                        >
                            Next
                        </button>
                    </nav>
                )}
            </div>
        </main>
    );
}
