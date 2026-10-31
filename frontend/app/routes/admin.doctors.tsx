import type { AdminDoctorListResponse, CreateDoctorRequest, DoctorStatus } from "@hms/shared";
import { type FormEvent, type JSX, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import {
    AdminDoctorApiError,
    createDoctorAccount,
    createDoctorProfile,
    fetchAdminDoctors,
} from "../lib/admin-doctors";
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

type DoctorForm = {
    name: string;
    email: string;
    password: string;
    specialisation_id: string;
    qualification: string;
    registration_no: string;
    years_experience: string;
    consultation_fee: string;
    bio: string;
};

const emptyDoctorForm: DoctorForm = {
    name: "",
    email: "",
    password: "",
    specialisation_id: "",
    qualification: "",
    registration_no: "",
    years_experience: "0",
    consultation_fee: "",
    bio: "",
};

export default function AdminDoctors(): JSX.Element {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [canAccess, setCanAccess] = useState(false);
    const [result, setResult] = useState<AdminDoctorListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [form, setForm] = useState<DoctorForm>(emptyDoctorForm);
    const [accountId, setAccountId] = useState<number | null>(null);
    const [formError, setFormError] = useState<string | null>(null);
    const [formSuccess, setFormSuccess] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);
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

    const updateForm = (field: keyof DoctorForm, value: string): void => {
        setForm((current) => ({ ...current, [field]: value }));
        setFormError(null);
        setFormSuccess(null);
    };

    const submitDoctor = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        setSubmitting(true);
        setFormError(null);
        setFormSuccess(null);

        let retainedAccountId = accountId;
        try {
            let createdAccountId = accountId;
            if (createdAccountId === null) {
                const account = await createDoctorAccount({
                    name: form.name,
                    email: form.email,
                    password: form.password,
                });
                createdAccountId = account.id;
                retainedAccountId = createdAccountId;
                setAccountId(createdAccountId);
            }

            const profile: CreateDoctorRequest = {
                user_id: createdAccountId,
                specialisation_id: Number(form.specialisation_id),
                qualification: form.qualification,
                registration_no: form.registration_no,
                years_experience: Number(form.years_experience),
                consultation_fee_minor: Math.round(Number(form.consultation_fee) * 100),
                bio: form.bio,
            };
            await createDoctorProfile(profile);
            setFormSuccess(`Doctor account ${createdAccountId} and profile created.`);
            setForm(emptyDoctorForm);
            setAccountId(null);
            const params = new URLSearchParams(queryString);
            params.set("page", String(page));
            params.set("pageSize", String(pageSize));
            setResult(await fetchAdminDoctors(params));
        } catch (caught: unknown) {
            setFormError(
                caught instanceof AdminDoctorApiError
                    ? retainedAccountId === null
                        ? caught.message
                        : `The account was retained (ID ${retainedAccountId ?? "unknown"}), but the profile was not created: ${caught.message}`
                    : caught instanceof Error
                      ? caught.message
                      : "Unable to create the doctor.",
            );
        } finally {
            setSubmitting(false);
        }
    };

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

                <section className="mt-6 rounded-xl border border-line bg-surface p-4 sm:p-5">
                    <div>
                        <h2 className="text-lg font-semibold text-fg">Create doctor</h2>
                        <p className="mt-1 text-sm text-fg-muted">
                            The account is created first. If profile creation fails, correct the
                            profile fields and submit again without creating another account.
                        </p>
                    </div>
                    <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={submitDoctor}>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Account name</span>
                            <input
                                required
                                value={form.name}
                                onChange={(event) => updateForm("name", event.target.value)}
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Email</span>
                            <input
                                required
                                type="email"
                                value={form.email}
                                onChange={(event) => updateForm("email", event.target.value)}
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Temporary password</span>
                            <input
                                required={accountId === null}
                                type="password"
                                minLength={8}
                                value={form.password}
                                onChange={(event) => updateForm("password", event.target.value)}
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Specialisation</span>
                            <select
                                required
                                value={form.specialisation_id}
                                onChange={(event) =>
                                    updateForm("specialisation_id", event.target.value)
                                }
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            >
                                <option value="">Choose a specialisation</option>
                                {(result?.specialisations ?? []).map((specialisation) => (
                                    <option key={specialisation.id} value={specialisation.id}>
                                        {specialisation.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Qualification</span>
                            <input
                                required
                                value={form.qualification}
                                onChange={(event) =>
                                    updateForm("qualification", event.target.value)
                                }
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">
                                Medical registration number
                            </span>
                            <input
                                required
                                value={form.registration_no}
                                onChange={(event) =>
                                    updateForm("registration_no", event.target.value)
                                }
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">Experience (years)</span>
                            <input
                                required
                                type="number"
                                min="0"
                                max="100"
                                step="1"
                                value={form.years_experience}
                                onChange={(event) =>
                                    updateForm("years_experience", event.target.value)
                                }
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5">
                            <span className="text-sm font-medium text-fg">
                                Consultation fee (INR)
                            </span>
                            <input
                                required
                                type="number"
                                min="0"
                                step="0.01"
                                value={form.consultation_fee}
                                onChange={(event) =>
                                    updateForm("consultation_fee", event.target.value)
                                }
                                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        <label className="space-y-1.5 sm:col-span-2">
                            <span className="text-sm font-medium text-fg">Biography</span>
                            <textarea
                                rows={4}
                                maxLength={1000}
                                value={form.bio}
                                onChange={(event) => updateForm("bio", event.target.value)}
                                className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                            />
                        </label>
                        {formError !== null ? (
                            <p
                                role="alert"
                                className="sm:col-span-2 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger-soft-fg"
                            >
                                {formError}
                            </p>
                        ) : null}
                        {formSuccess !== null ? (
                            <p
                                role="status"
                                className="sm:col-span-2 rounded-lg border border-success-line bg-success-soft px-3 py-2 text-sm text-success-soft-fg"
                            >
                                {formSuccess}
                            </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                            <button
                                type="submit"
                                disabled={submitting}
                                className="rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-fg hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
                            >
                                {submitting
                                    ? "Saving..."
                                    : accountId === null
                                      ? "Create doctor"
                                      : "Retry profile creation"}
                            </button>
                            {accountId !== null ? (
                                <span className="text-sm text-fg-muted">
                                    Account retained: ID {accountId}
                                </span>
                            ) : null}
                        </div>
                    </form>
                </section>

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
