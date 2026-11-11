import type { LabOrderQueueResponse } from "@hms/shared";
import { type FormEvent, type JSX, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatDateTime } from "../lib/format";
import { collectLabSample, enterLabResults, fetchLabOrders, verifyLabResults } from "../lib/lab";
import type { Route } from "./+types/admin.lab-orders";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Laboratory work queue | HMS" }];
}

type LabOrder = LabOrderQueueResponse["orders"][number];
type EditableItem = LabOrder["items"][number];

const statusClass: Record<string, string> = {
    ORDERED: "bg-warning-soft text-warning-soft-fg ring-warning-line",
    SAMPLE_COLLECTED: "bg-accent-soft text-accent-soft-fg ring-accent-line",
    RESULT_ENTERED: "bg-primary-soft text-primary-soft-fg ring-primary-line",
    VERIFIED: "bg-success-soft text-success-soft-fg ring-success-line",
};

export default function AdminLabOrders(): JSX.Element {
    const navigate = useNavigate();
    const [orders, setOrders] = useState<LabOrder[]>([]);
    const [selected, setSelected] = useState<LabOrder | null>(null);
    const [items, setItems] = useState<EditableItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) {
            navigate("/login", { replace: true });
            return;
        }
        if (session.role !== "LAB_TECHNICIAN") {
            navigate("/dashboard", { replace: true });
            return;
        }
        void fetchLabOrders()
            .then((result) => setOrders(result.orders))
            .catch((caught: unknown) =>
                setError(caught instanceof Error ? caught.message : "Unable to load lab orders."),
            )
            .finally(() => setLoading(false));
    }, [navigate]);

    const choose = (order: LabOrder): void => {
        setSelected(order);
        setItems(order.items);
        setError(null);
        setNotice(null);
    };

    const refresh = async (): Promise<void> => {
        const result = await fetchLabOrders();
        setOrders(result.orders);
        if (selected !== null) {
            const next = result.orders.find((order) => order.id === selected.id) ?? null;
            setSelected(next);
            setItems(next?.items ?? []);
        }
    };

    const collect = async (order: LabOrder): Promise<void> => {
        setBusy(true);
        setError(null);
        try {
            await collectLabSample(order.id);
            await refresh();
            setNotice("Sample marked as collected.");
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to collect the sample.");
        } finally {
            setBusy(false);
        }
    };

    const saveResults = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        if (selected === null) return;
        setBusy(true);
        setError(null);
        try {
            await enterLabResults(selected.id, items);
            await refresh();
            setNotice("Results entered. They can now be reviewed and verified.");
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to save results.");
        } finally {
            setBusy(false);
        }
    };

    const verify = async (): Promise<void> => {
        if (selected === null || !window.confirm("Verify these results and release them?")) return;
        setBusy(true);
        setError(null);
        try {
            await verifyLabResults(selected.id);
            await refresh();
            setNotice("Results verified and released.");
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to verify results.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-medium text-primary">Laboratory</p>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight">Result work queue</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Collect samples, enter per-test values, review abnormal flags, and verify
                    completed results.
                </p>
                {(error !== null || notice !== null) && (
                    <p
                        className={`mt-4 rounded-xl border p-4 text-sm ${error !== null ? "border-danger-line bg-danger-soft text-danger-soft-fg" : "border-success-line bg-success-soft text-success-soft-fg"}`}
                        role={error !== null ? "alert" : "status"}
                    >
                        {error ?? notice}
                    </p>
                )}
                <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                    <section>
                        <h2 className="mb-3 text-sm font-semibold">Orders</h2>
                        {loading ? (
                            <div
                                className="h-64 animate-pulse rounded-xl bg-line"
                                role="status"
                                aria-label="Loading lab orders"
                            />
                        ) : orders.length === 0 ? (
                            <p className="rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                                No lab orders are waiting in the queue.
                            </p>
                        ) : (
                            <ul className="space-y-3">
                                {orders.map((order) => (
                                    <li key={order.id}>
                                        <button
                                            type="button"
                                            onClick={() => choose(order)}
                                            className={`w-full rounded-xl border p-4 text-left shadow-xs ${selected?.id === order.id ? "border-primary-line bg-primary-soft" : "border-line bg-surface hover:bg-surface-hover"}`}
                                        >
                                            <span className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="font-medium">
                                                    Order #{order.id} · {order.patient_name}
                                                </span>
                                                <span
                                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${statusClass[order.status] ?? "bg-surface-sunken text-fg-subtle ring-line"}`}
                                                >
                                                    {order.status.replaceAll("_", " ")}
                                                </span>
                                            </span>
                                            <span className="mt-2 block text-sm text-fg-muted">
                                                Dr. {order.doctor_name} ·{" "}
                                                {formatDateTime(order.ordered_at)} ·{" "}
                                                {order.items.length} tests
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                    <section className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                        {selected === null ? (
                            <p className="py-12 text-center text-sm text-fg-muted">
                                Select an order to review its tests.
                            </p>
                        ) : (
                            <>
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div>
                                        <h2 className="text-lg font-semibold">
                                            Order #{selected.id}
                                        </h2>
                                        <p className="mt-1 text-sm text-fg-muted">
                                            {selected.patient_name} · Dr. {selected.doctor_name}
                                        </p>
                                    </div>
                                    {selected.status === "ORDERED" && (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void collect(selected)}
                                            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                                        >
                                            Collect sample
                                        </button>
                                    )}
                                </div>
                                <form className="mt-6 space-y-4" onSubmit={saveResults}>
                                    {items.map((item, index) => (
                                        <fieldset
                                            key={item.id}
                                            className="rounded-lg border border-line p-4"
                                        >
                                            <legend className="px-1 text-sm font-semibold">
                                                {item.test_code} · {item.test_name}
                                            </legend>
                                            <p className="mt-1 text-xs text-fg-muted">
                                                Reference range:{" "}
                                                {item.reference_range ?? "Not provided"}
                                            </p>
                                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                                <label className="space-y-1.5">
                                                    <span className="text-sm font-medium">
                                                        Result value
                                                    </span>
                                                    <input
                                                        required
                                                        disabled={
                                                            selected.status !==
                                                                "SAMPLE_COLLECTED" || busy
                                                        }
                                                        value={item.value ?? ""}
                                                        onChange={(event) =>
                                                            setItems((current) =>
                                                                current.map((entry, entryIndex) =>
                                                                    entryIndex === index
                                                                        ? {
                                                                              ...entry,
                                                                              value: event.target
                                                                                  .value,
                                                                          }
                                                                        : entry,
                                                                ),
                                                            )
                                                        }
                                                        className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg disabled:opacity-60"
                                                    />
                                                </label>
                                                <label className="space-y-1.5">
                                                    <span className="text-sm font-medium">
                                                        Unit
                                                    </span>
                                                    <input
                                                        required
                                                        disabled={
                                                            selected.status !==
                                                                "SAMPLE_COLLECTED" || busy
                                                        }
                                                        value={item.unit ?? ""}
                                                        onChange={(event) =>
                                                            setItems((current) =>
                                                                current.map((entry, entryIndex) =>
                                                                    entryIndex === index
                                                                        ? {
                                                                              ...entry,
                                                                              unit: event.target
                                                                                  .value,
                                                                          }
                                                                        : entry,
                                                                ),
                                                            )
                                                        }
                                                        className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg disabled:opacity-60"
                                                    />
                                                </label>
                                            </div>
                                            {item.abnormal_flag === true && (
                                                <p className="mt-3 rounded-lg bg-warning-soft p-3 text-sm text-warning-soft-fg">
                                                    Abnormal result: review before verification.
                                                </p>
                                            )}
                                        </fieldset>
                                    ))}
                                    {selected.status === "SAMPLE_COLLECTED" && (
                                        <button
                                            type="submit"
                                            disabled={busy}
                                            className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                                        >
                                            {busy ? "Saving…" : "Save results"}
                                        </button>
                                    )}
                                    {selected.status === "RESULT_ENTERED" && (
                                        <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => void verify()}
                                            className="inline-flex h-9 items-center justify-center rounded-lg bg-success px-4 text-sm font-medium text-success-fg shadow-xs hover:bg-success-hover disabled:pointer-events-none disabled:opacity-50"
                                        >
                                            Verify and release
                                        </button>
                                    )}
                                    {selected.status === "VERIFIED" && (
                                        <p className="rounded-lg bg-success-soft p-3 text-sm text-success-soft-fg">
                                            Verified results are released to the patient and
                                            ordering doctor.
                                        </p>
                                    )}
                                </form>
                            </>
                        )}
                    </section>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
