import type { AdminDoctorListResponse, DoctorStatus } from "@hms/shared";
import { type JSX, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { AdminDoctorApiError, fetchAdminDoctors } from "../lib/admin-doctors";
import { getSession } from "../lib/auth";
import { formatMinorCurrencyString } from "../lib/format";
import { useDebouncedValue } from "../lib/use-debounced-value";
import type { Route } from "./+types/admin.doctors";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Doctor management | HMS" }];
}

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

const STATUS_LABELS: Record<DoctorStatus, string> = {
    ACTIVE: "Active",
    ON_LEAVE: "On leave",
    INACTIVE: "Inactive",
    RETIRED: "Retired",
};

const statusBadgeClass: Record<DoctorStatus, string> = {
    ACTIVE: "bg-success-soft text-success-soft-fg ring-success-line",
    ON_LEAVE: "bg-warning-soft text-warning-soft-fg ring-warning-line",
    INACTIVE: "bg-surface-sunken text-fg-subtle ring-line",
    RETIRED: "bg-danger-soft text-danger-soft-fg ring-danger-line",
};

const isAdminRole = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";

export default function AdminDoctors(): JSX.Element {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [canAccess, setCanAccess] = useState(false);
    const [result, setResult] = useState<AdminDoctorListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const queryString = searchParams.toString();
    const query = new URLSearchParams(queryString);
    const search = query.get("q") ?? "";
    const [searchInput, setSearchInput] = useState(search);
    const debouncedSearch = useDebouncedValue(searchInput);
    const specialisationId = query.get("specialisation_id") ?? "";
    const status = query.get("status") ?? "";
    const page = Math.max(1, Number.parseInt(query.get("page") ?? "1", 10) || 1);
    const requestedPageSize = Number.parseInt(query.get("pageSize") ?? "20", 10);
    const pageSize = PAGE_SIZE_OPTIONS.includes(
        requestedPageSize as (typeof PAGE_SIZE_OPTIONS)[number],
    )
        ? requestedPageSize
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
        const session = getSession();
        if (session === null) {
            navigate("/login", { replace: true });
            return;
        }
        if (!isAdminRole(session.role)) {
            navigate("/dashboard", { replace: true });
            return;
        }

        setCanAccess(true);
    }, [navigate]);

    useEffect(() => {
        if (!canAccess) {
            return;
        }

        let active = true;
        setLoading(true);
        setError(null);

        const loadDoctors = async (): Promise<void> => {
            try {
                const params = new URLSearchParams(queryString);
                params.set("page", String(page));
                params.set("pageSize", String(pageSize));
                const response = await fetchAdminDoctors(params);
                if (active) {
                    setResult(response);
                }
            } catch (caught: unknown) {
                if (active) {
                    setError(
                        caught instanceof AdminDoctorApiError && caught.status === 403
                            ? "Your role cannot access doctor management."
                            : caught instanceof Error
                              ? caught.message
                              : "Unable to load doctor records.",
                    );
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        };

        void loadDoctors();
        return () => {
            active = false;
        };
    }, [canAccess, page, pageSize, queryString]);

    const updateParams = (updates: Record<string, string | null>): void => {
        const next = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value === null || value.length === 0) {
                next.delete(key);
            } else {
                next.set(key, value);
            }
        });
        if (
            updates.q !== undefined ||
            updates.specialisation_id !== undefined ||
            updates.status !== undefined
        ) {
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
                    <p className="text-sm font-medium text-primary">Admin</p>
                    <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">
                        Doctor management
                    </h1>
                    <p className="mt-2 text-sm text-fg-muted">
                        Search doctors and filter by specialisation or current status.
                    </p>
                </div>

                <section
                    className="mt-6 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"
                    aria-label="Doctor list filters"
                >
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Search</span>
                        <input
                            type="search"
                            maxLength={120}
                            value={searchInput}
                            onChange={(event) => setSearchInput(event.target.value)}
                            placeholder="Name, registration, or qualification"
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Specialisation</span>
                        <select
                            value={specialisationId}
                            onChange={(event) =>
                                updateParams({ specialisation_id: event.target.value })
                            }
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            <option value="">All specialisations</option>
                            {(result?.specialisations ?? []).map((specialisation) => (
                                <option key={specialisation.id} value={specialisation.id}>
                                    {specialisation.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Status</span>
                        <select
                            value={status}
                            onChange={(event) => updateParams({ status: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            <option value="">All statuses</option>
                            {Object.entries(STATUS_LABELS).map(([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </label>
                </section>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-muted" aria-live="polite">
                        Showing {firstResult}-{lastResult} of {result?.total ?? 0} doctors
                    </p>
                    {(search || specialisationId || status) && (
                        <button
                            type="button"
                            onClick={() => setSearchParams(new URLSearchParams())}
                            className="text-sm font-medium text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                        >
                            Clear filters
                        </button>
                    )}
                </div>

                <section className="mt-3 space-y-3" aria-label="Doctors">
                    {loading ? (
                        <p
                            className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-fg-muted"
                            role="status"
                        >
                            Loading doctor records...
                        </p>
                    ) : error !== null ? (
                        <p
                            className="rounded-xl border border-danger-line bg-danger-soft px-4 py-6 text-sm text-danger-soft-fg"
                            role="alert"
                        >
                            {error}
                        </p>
                    ) : result?.doctors.length ? (
                        result.doctors.map((doctor) => (
                            <article
                                key={doctor.id}
                                className="rounded-xl border border-line bg-surface p-4 shadow-xs sm:p-5"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <h2 className="font-semibold text-fg">{doctor.name}</h2>
                                        <p className="mt-1 text-sm text-fg-muted">
                                            {doctor.specialisation} · {doctor.department}
                                        </p>
                                    </div>
                                    <span
                                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusBadgeClass[doctor.status]}`}
                                    >
                                        {STATUS_LABELS[doctor.status]}
                                    </span>
                                </div>
                                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
                                    <div className="col-span-2 sm:col-span-3">
                                        <dt className="text-xs text-fg-subtle">Qualification</dt>
                                        <dd className="mt-0.5 text-fg">{doctor.qualification}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-fg-subtle">Registration</dt>
                                        <dd className="mt-0.5 break-all font-mono text-xs text-fg">
                                            {doctor.registration_no}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-xs text-fg-subtle">Experience</dt>
                                        <dd className="mt-0.5 text-fg">
                                            {doctor.years_experience} years
                                        </dd>
                                    </div>
                                    <div className="col-span-2 sm:col-span-1">
                                        <dt className="text-xs text-fg-subtle">Consultation fee</dt>
                                        <dd className="mt-0.5 text-fg">
                                            {formatMinorCurrencyString(
                                                doctor.consultation_fee_minor,
                                            )}
                                        </dd>
                                    </div>
                                </dl>
                            </article>
                        ))
                    ) : (
                        <p className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-fg-muted">
                            No doctors match these filters.
                        </p>
                    )}
                </section>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-fg-subtle">
                        <span>Per page</span>
                        <select
                            value={pageSize}
                            onChange={(event) =>
                                updateParams({ pageSize: event.target.value, page: null })
                            }
                            className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                            {PAGE_SIZE_OPTIONS.map((size) => (
                                <option key={size} value={size}>
                                    {size}
                                </option>
                            ))}
                        </select>
                    </label>
                    <nav className="flex items-center gap-2" aria-label="Doctor list pagination">
                        <button
                            type="button"
                            disabled={loading || page <= 1}
                            onClick={() =>
                                updateParams({ page: page > 2 ? String(page - 1) : null })
                            }
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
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
                            className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
                        >
                            Next
                        </button>
                    </nav>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
