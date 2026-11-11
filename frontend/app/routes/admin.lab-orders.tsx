import type { EnterLabResultsRequest, LabOrderQueueResponse } from "@hms/shared";
import { type FormEvent, type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import {
    collectLabSample,
    enterLabResults,
    fetchUnverifiedLabOrders,
    verifyLabResults,
} from "../lib/lab-tests";

const canManageResults = (role: string): boolean =>
    role === "ADMIN" || role === "SUPER_ADMIN" || role === "LAB_TECHNICIAN";

export function meta() {
    return [{ title: "Lab orders | HMS" }];
}

export default function AdminLabOrders(): JSX.Element {
    const navigate = useNavigate();
    const [result, setResult] = useState<LabOrderQueueResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) navigate("/login", { replace: true });
        else if (!canManageResults(session.role)) navigate("/dashboard", { replace: true });
    }, [navigate]);

    const load = useCallback(async (): Promise<void> => {
        setLoading(true);
        setError(null);
        try {
            setResult(await fetchUnverifiedLabOrders());
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to load the lab queue.");
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const act = async (
        id: number,
        action: () => Promise<unknown>,
        success: string,
    ): Promise<void> => {
        setBusyId(id);
        setError(null);
        setNotice(null);
        try {
            await action();
            setNotice(success);
            await load();
        } catch (caught: unknown) {
            setError(
                caught instanceof Error ? caught.message : "The lab order could not be updated.",
            );
        } finally {
            setBusyId(null);
        }
    };

    const submitResults = async (
        event: FormEvent<HTMLFormElement>,
        order: LabOrderQueueResponse["orders"][number],
    ): Promise<void> => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const items: EnterLabResultsRequest["items"] = order.items.map((item) => ({
            id: item.id,
            value: String(data.get(`value-${item.id}`) ?? ""),
            unit: String(data.get(`unit-${item.id}`) ?? ""),
            reference_range: item.reference_range,
            report_file_url: String(data.get(`report-${item.id}`) ?? "") || null,
        }));
        await act(
            order.id,
            () => enterLabResults(order.id, { items }),
            "Results saved and ready for verification.",
        );
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-semibold text-primary">Laboratory</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">Lab orders</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Collect samples, enter results, then verify them before they appear in patient
                    records.
                </p>
                {error !== null && (
                    <p
                        className="mt-5 rounded-lg bg-danger-soft p-3 text-sm text-danger-soft-fg"
                        role="alert"
                    >
                        {error}
                    </p>
                )}
                {notice !== null && (
                    <p
                        className="mt-5 rounded-lg bg-success-soft p-3 text-sm text-success-soft-fg"
                        role="status"
                    >
                        {notice}
                    </p>
                )}
                {loading ? (
                    <p className="mt-6 text-sm text-fg-muted" role="status">
                        Loading orders…
                    </p>
                ) : result === null || result.orders.length === 0 ? (
                    <p className="mt-6 rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                        No unverified lab orders.
                    </p>
                ) : (
                    <div className="mt-6 space-y-4">
                        {result.orders.map((order) => (
                            <article
                                key={order.id}
                                className="rounded-xl border border-line bg-surface p-5 shadow-xs"
                            >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <h2 className="font-semibold">
                                            Order #{order.id} · {order.patient_name}
                                        </h2>
                                        <p className="mt-1 text-sm text-fg-muted">
                                            Ordered by Dr. {order.doctor_name} ·{" "}
                                            {formatDateTime(order.ordered_at)}
                                        </p>
                                    </div>
                                    <span className="rounded-full border border-line px-2.5 py-1 text-xs font-medium">
                                        {order.status.toLowerCase().replaceAll("_", " ")}
                                    </span>
                                </div>
                                <ul className="mt-4 divide-y divide-line">
                                    {order.items.map((item) => (
                                        <li key={item.id} className="py-3 text-sm">
                                            <span className="font-medium">{item.test_name}</span>{" "}
                                            <span className="font-mono text-xs text-fg-subtle">
                                                {item.test_code}
                                            </span>
                                            <span className="block text-fg-muted">
                                                Reference: {item.reference_range ?? "Not specified"}
                                                {item.value !== null
                                                    ? ` · Result: ${item.value} ${item.unit ?? ""}`
                                                    : ""}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                                {order.status === "ORDERED" && (
                                    <button
                                        type="button"
                                        disabled={busyId !== null}
                                        onClick={() =>
                                            void act(
                                                order.id,
                                                () => collectLabSample(order.id),
                                                "Sample marked as collected.",
                                            )
                                        }
                                        className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                    >
                                        {busyId === order.id ? "Saving…" : "Mark sample collected"}
                                    </button>
                                )}
                                {order.status === "SAMPLE_COLLECTED" && (
                                    <form
                                        onSubmit={(event) => void submitResults(event, order)}
                                        className="mt-4 space-y-3 border-t border-line pt-4"
                                    >
                                        <h3 className="font-medium">Enter results</h3>
                                        {order.items.map((item) => (
                                            <fieldset
                                                key={item.id}
                                                className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-2"
                                            >
                                                <legend className="px-1 text-sm font-medium">
                                                    {item.test_name}
                                                </legend>
                                                <label className="text-sm">
                                                    Value
                                                    <input
                                                        required
                                                        name={`value-${item.id}`}
                                                        maxLength={500}
                                                        className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                                                    />
                                                </label>
                                                <label className="text-sm">
                                                    Unit
                                                    <input
                                                        required
                                                        name={`unit-${item.id}`}
                                                        maxLength={50}
                                                        className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                                                    />
                                                </label>
                                                <label className="text-sm sm:col-span-2">
                                                    Report PDF URL (optional)
                                                    <input
                                                        type="url"
                                                        name={`report-${item.id}`}
                                                        placeholder="https://…/report.pdf"
                                                        className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3 placeholder:text-fg-subtle"
                                                    />
                                                </label>
                                            </fieldset>
                                        ))}
                                        <button
                                            type="submit"
                                            disabled={busyId !== null}
                                            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                        >
                                            Save results
                                        </button>
                                    </form>
                                )}
                                {order.status === "RESULT_ENTERED" && (
                                    <button
                                        type="button"
                                        disabled={busyId !== null}
                                        onClick={() =>
                                            void act(
                                                order.id,
                                                () => verifyLabResults(order.id),
                                                "Results verified and released to the patient and ordering doctor.",
                                            )
                                        }
                                        className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                                    >
                                        {busyId === order.id
                                            ? "Verifying…"
                                            : "Verify and release results"}
                                    </button>
                                )}
                            </article>
                        ))}
                    </div>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
