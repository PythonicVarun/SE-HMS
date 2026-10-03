import type { PatientListResponse } from "@hms/shared";
import { toTitleCase } from "@hms/shared";
import { type JSX, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatDate } from "../lib/format";
import { fetchPatients, PatientApiError } from "../lib/patients";
import { useDebouncedValue } from "../lib/use-debounced-value";
import type { Route } from "./+types/patients";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Patients | HMS" }];
}

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

export default function Patients(): JSX.Element {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [result, setResult] = useState<PatientListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const queryString = searchParams.toString();
    const query = new URLSearchParams(queryString);
    const search = query.get("q") ?? "";
    const [searchInput, setSearchInput] = useState(search);
    const debouncedSearch = useDebouncedValue(searchInput);
    const gender = query.get("gender") ?? "";
    const sort = query.get("sort") ?? "name";
    const order = query.get("order") ?? "asc";
    const page = Math.max(1, Number.parseInt(query.get("page") ?? "1", 10) || 1);
    const pageSize = PAGE_SIZE_OPTIONS.includes(
        Number.parseInt(query.get("pageSize") ?? "20", 10) as (typeof PAGE_SIZE_OPTIONS)[number],
    )
        ? Number.parseInt(query.get("pageSize") ?? "20", 10)
        : 20;

    useEffect(() => setSearchInput(search), [search]);
    useEffect(() => {
        if (debouncedSearch !== search) {
            const next = new URLSearchParams(searchParams);
            if (debouncedSearch) next.set("q", debouncedSearch);
            else next.delete("q");
            next.delete("page");
            setSearchParams(next);
        }
    }, [debouncedSearch, search, searchParams, setSearchParams]);

    useEffect(() => {
        if (getSession() === null) {
            navigate("/login", { replace: true });
            return;
        }

        setIsAuthenticated(true);
    }, [navigate]);

    useEffect(() => {
        if (!isAuthenticated) {
            return;
        }

        let active = true;
        setLoading(true);
        setError(null);

        const loadPatients = async (): Promise<void> => {
            try {
                const response = await fetchPatients(new URLSearchParams(queryString));
                if (active) {
                    setResult(response);
                }
            } catch (caught: unknown) {
                if (active) {
                    setError(
                        caught instanceof PatientApiError && caught.status === 403
                            ? "Your role cannot access the patient directory."
                            : caught instanceof Error
                              ? caught.message
                              : "Unable to load patient records.",
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        void loadPatients();
        return () => {
            active = false;
        };
    }, [isAuthenticated, queryString]);

    const updateParams = (updates: Record<string, string | null>): void => {
        const next = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === null || value.length === 0) {
                next.delete(key);
            } else {
                next.set(key, value);
            }
        });
        if (updates.q !== undefined || updates.gender !== undefined) {
            next.delete("page");
        }
        setSearchParams(next);
    };

    const totalPages = Math.max(1, Math.ceil((result?.total ?? 0) / pageSize));
    const firstResult = result === null || result.total === 0 ? 0 : (page - 1) * pageSize + 1;
    const lastResult = Math.min(page * pageSize, result?.total ?? 0);

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <div>
                    <p className="text-sm font-medium text-primary">HMS</p>
                    <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                        Patient directory
                    </h1>
                </div>

                <section
                    className="mt-6 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_10rem_12rem_10rem_8rem]"
                    aria-label="Patient directory filters"
                >
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Search</span>
                        <input
                            type="search"
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder="MRN, name, or phone"
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Gender</span>
                        <select
                            value={gender}
                            onChange={(event) => updateParams({ gender: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            <option value="">All</option>
                            <option value="MALE">Male</option>
                            <option value="FEMALE">Female</option>
                            <option value="OTHER">Other</option>
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Sort by</span>
                        <select
                            value={sort}
                            onChange={(event) => updateParams({ sort: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            <option value="name">Name</option>
                            <option value="mrn">MRN</option>
                            <option value="created_at">Date added</option>
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Order</span>
                        <select
                            value={order}
                            onChange={(event) => updateParams({ order: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            <option value="asc">Ascending</option>
                            <option value="desc">Descending</option>
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Per page</span>
                        <select
                            value={pageSize}
                            onChange={(event) =>
                                updateParams({ pageSize: event.target.value, page: null })
                            }
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            {PAGE_SIZE_OPTIONS.map((size) => (
                                <option key={size} value={size}>
                                    {size}
                                </option>
                            ))}
                        </select>
                    </label>
                </section>

                {error !== null ? (
                    <section
                        className="mt-6 rounded-xl border border-danger-line bg-danger-soft p-4 text-sm text-danger-soft-fg"
                        role="alert"
                    >
                        {error}
                    </section>
                ) : (
                    <>
                        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-fg-muted">
                                {loading
                                    ? "Loading patients..."
                                    : `${result?.total ?? 0} patients found`}
                            </p>
                            {(search || gender) && (
                                <button
                                    type="button"
                                    onClick={() => setSearchParams(new URLSearchParams())}
                                    className="text-sm font-medium text-primary hover:text-primary-hover"
                                >
                                    Clear filters
                                </button>
                            )}
                        </div>

                        <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-surface">
                            <table className="w-full text-sm">
                                <thead className="bg-surface-sunken text-left text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    <tr>
                                        <th className="px-4 py-3">MRN</th>
                                        <th className="px-4 py-3">Patient</th>
                                        <th className="px-4 py-3">Date of birth</th>
                                        <th className="px-4 py-3">Gender</th>
                                        <th className="px-4 py-3">Phone</th>
                                        <th className="px-4 py-3 text-right">Profile</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {loading ? (
                                        <tr>
                                            <td
                                                className="px-4 py-8 text-center text-fg-muted"
                                                colSpan={6}
                                            >
                                                Loading patient records...
                                            </td>
                                        </tr>
                                    ) : result?.patients.length ? (
                                        result.patients.map((patient) => (
                                            <tr
                                                key={patient.id}
                                                className="border-t border-line hover:bg-surface-hover"
                                            >
                                                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">
                                                    {patient.mrn}
                                                </td>
                                                <td className="px-4 py-3 font-medium text-fg">
                                                    {patient.name}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3">
                                                    {formatDate(patient.date_of_birth)}
                                                </td>
                                                <td className="px-4 py-3">
                                                    {toTitleCase(patient.gender)}
                                                </td>
                                                <td className="whitespace-nowrap px-4 py-3">
                                                    {patient.phone ?? "Not provided"}
                                                </td>
                                                <td className="px-4 py-3 text-right">
                                                    <Link
                                                        className="font-medium text-primary hover:text-primary-hover"
                                                        to={`/patients/${patient.id}`}
                                                    >
                                                        View
                                                    </Link>
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td
                                                className="px-4 py-10 text-center text-fg-muted"
                                                colSpan={6}
                                            >
                                                No patients match these filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs text-fg-subtle">
                                Showing {firstResult}-{lastResult} of {result?.total ?? 0}
                            </p>
                            <nav
                                className="flex items-center gap-2"
                                aria-label="Patient directory pagination"
                            >
                                <button
                                    type="button"
                                    disabled={loading || page <= 1}
                                    onClick={() =>
                                        updateParams({ page: page > 2 ? String(page - 1) : null })
                                    }
                                    className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
                                >
                                    Previous
                                </button>
                                <span className="px-2 text-sm text-fg-muted">
                                    Page {page} of {totalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={loading || page >= totalPages}
                                    onClick={() => updateParams({ page: String(page + 1) })}
                                    className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-50"
                                >
                                    Next
                                </button>
                            </nav>
                        </div>
                    </>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
