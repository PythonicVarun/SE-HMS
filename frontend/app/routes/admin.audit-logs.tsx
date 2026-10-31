import type { AuditLogListResponse } from "@hms/shared";
import { type JSX, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { AdminAuditLogApiError, fetchAdminAuditLogs } from "../lib/admin-audit-logs";
import { getSession } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import type { Route } from "./+types/admin.audit-logs";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Audit log | HMS" }];
}

const PAGE_SIZE = 20;
const isAdminRole = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";

export default function AdminAuditLogs(): JSX.Element {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [canAccess, setCanAccess] = useState(false);
    const [result, setResult] = useState<AuditLogListResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const actor = searchParams.get("actor") ?? "";
    const entityType = searchParams.get("entity_type") ?? "";
    const startDate = searchParams.get("start_date") ?? "";
    const endDate = searchParams.get("end_date") ?? "";
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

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
        if (!canAccess) return;
        let active = true;
        setLoading(true);
        setError(null);
        const load = async (): Promise<void> => {
            try {
                const response = await fetchAdminAuditLogs(new URLSearchParams(searchParams));
                if (active) setResult(response);
            } catch (caught: unknown) {
                if (active) {
                    setError(
                        caught instanceof AdminAuditLogApiError && caught.status === 403
                            ? "Your role cannot access the audit log."
                            : caught instanceof Error
                              ? caught.message
                              : "Unable to load audit logs.",
                    );
                }
            } finally {
                if (active) setLoading(false);
            }
        };
        void load();
        return () => {
            active = false;
        };
    }, [canAccess, searchParams]);

    const updateFilters = (updates: Record<string, string>): void => {
        const next = new URLSearchParams(searchParams);
        Object.entries(updates).forEach(([key, value]) => {
            if (value) next.set(key, value);
            else next.delete(key);
        });
        if (updates.page === undefined) {
            next.delete("page");
        }
        setSearchParams(next);
    };

    const totalPages = Math.max(1, Math.ceil((result?.total ?? 0) / PAGE_SIZE));

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-medium text-primary">Admin</p>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight text-fg">Audit log</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Review administrative activity without exposing protected before and after
                    details.
                </p>

                <section
                    className="mt-6 grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4"
                    aria-label="Audit log filters"
                >
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Actor</span>
                        <input
                            type="search"
                            value={actor}
                            onChange={(event) => updateFilters({ actor: event.target.value })}
                            placeholder="Name or email"
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Entity type</span>
                        <input
                            type="search"
                            value={entityType}
                            onChange={(event) => updateFilters({ entity_type: event.target.value })}
                            placeholder="e.g. user"
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">Start date</span>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(event) => updateFilters({ start_date: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                    <label className="space-y-1.5">
                        <span className="text-sm font-medium text-fg">End date</span>
                        <input
                            type="date"
                            value={endDate}
                            onChange={(event) => updateFilters({ end_date: event.target.value })}
                            className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus"
                        />
                    </label>
                </section>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-fg-muted" aria-live="polite">
                        {result?.total ?? 0} audit {result?.total === 1 ? "entry" : "entries"}
                    </p>
                    {(actor || entityType || startDate || endDate) && (
                        <button
                            type="button"
                            onClick={() => setSearchParams(new URLSearchParams())}
                            className="text-sm font-medium text-primary hover:text-primary-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                        >
                            Reset filters
                        </button>
                    )}
                </div>

                <section className="mt-3" aria-label="Audit log entries">
                    {loading ? (
                        <p
                            className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-fg-muted"
                            role="status"
                        >
                            Loading audit logs...
                        </p>
                    ) : error !== null ? (
                        <p
                            className="rounded-xl border border-danger-line bg-danger-soft px-4 py-6 text-sm text-danger-soft-fg"
                            role="alert"
                        >
                            {error}
                        </p>
                    ) : result?.audit_logs.length ? (
                        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                            <table className="w-full text-sm">
                                <thead className="bg-surface-sunken text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    <tr>
                                        <th className="px-4 py-2.5 text-left">Timestamp</th>
                                        <th className="px-4 py-2.5 text-left">Action</th>
                                        <th className="px-4 py-2.5 text-left">Entity</th>
                                        <th className="px-4 py-2.5 text-left">Actor</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {result.audit_logs.map((entry) => (
                                        <tr
                                            key={entry.id}
                                            className="border-t border-line hover:bg-surface-hover"
                                        >
                                            <td className="whitespace-nowrap px-4 py-3 text-fg-muted">
                                                {formatDateTime(entry.created_at)}
                                            </td>
                                            <td className="px-4 py-3 font-medium text-fg">
                                                {entry.action}
                                            </td>
                                            <td className="px-4 py-3 text-fg-muted">
                                                {entry.entity_type}
                                                {entry.entity_id === null
                                                    ? ""
                                                    : ` #${entry.entity_id}`}
                                            </td>
                                            <td className="px-4 py-3 text-fg">
                                                {entry.actor.name}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-sm text-fg-muted">
                            No audit entries match these filters.
                        </p>
                    )}
                </section>

                <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                        type="button"
                        disabled={loading || page <= 1}
                        onClick={() => updateFilters({ page: String(page - 1) })}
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
                        onClick={() => updateFilters({ page: String(page + 1) })}
                        className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium text-fg hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
                    >
                        Next
                    </button>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
