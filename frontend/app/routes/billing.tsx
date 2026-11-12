import type { UnbilledLabChargesResponse } from "@hms/shared";
import { type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import {
    BillingApiError,
    fetchUnbilledLabCharges,
    getOrCreateEncounterInvoice,
    postLabChargeToInvoice,
} from "../lib/billing";
import { formatMinorCurrencyString } from "../lib/format";

type UnbilledCharge = UnbilledLabChargesResponse["charges"][number];

const canManageBilling = (role: string): boolean =>
    role === "RECEPTIONIST" || role === "ADMIN" || role === "SUPER_ADMIN";

export function meta() {
    return [{ title: "Billing | HMS" }];
}

export default function Billing(): JSX.Element {
    const navigate = useNavigate();
    const [charges, setCharges] = useState<UnbilledCharge[]>([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) navigate("/login", { replace: true });
        else if (!canManageBilling(session.role)) navigate("/dashboard", { replace: true });
    }, [navigate]);

    const load = useCallback(async (): Promise<void> => {
        setLoading(true);
        setError(null);
        try {
            setCharges((await fetchUnbilledLabCharges()).charges);
        } catch (caught: unknown) {
            setError(
                caught instanceof BillingApiError && caught.status === 403
                    ? "Your role cannot manage billing."
                    : caught instanceof Error
                      ? caught.message
                      : "Unable to load unbilled lab tests.",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const addCharge = async (charge: UnbilledCharge): Promise<void> => {
        setBusyId(charge.source_id);
        setError(null);
        setNotice(null);
        try {
            await getOrCreateEncounterInvoice(charge.encounter_id);
            const invoice = await postLabChargeToInvoice(charge.encounter_id, charge.source_id);
            setNotice(
                `${charge.test_name} added to invoice ${invoice.number}. New total: ${formatMinorCurrencyString(invoice.total_minor)}.`,
            );
            await load();
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to add the lab charge.");
        } finally {
            setBusyId(null);
        }
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-semibold text-primary">Billing</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">Unbilled lab tests</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Add ordered lab tests to a draft patient invoice. Issued invoices cannot be
                    changed.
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
                        Loading unbilled lab tests…
                    </p>
                ) : charges.length === 0 ? (
                    <p className="mt-6 rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                        No unbilled lab tests are available.
                    </p>
                ) : (
                    <div className="mt-6 space-y-4">
                        {charges.map((charge) => (
                            <article
                                key={charge.source_id}
                                className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="min-w-0">
                                    <h2 className="font-semibold text-fg">{charge.test_name}</h2>
                                    <p className="mt-1 text-sm text-fg-muted">
                                        {charge.patient_name} · Lab order #{charge.order_id} ·
                                        Encounter #{charge.encounter_id}
                                    </p>
                                    <p className="mt-1 text-xs text-fg-subtle">
                                        Order status: {charge.order_status.replaceAll("_", " ")}
                                    </p>
                                </div>
                                <div className="flex shrink-0 items-center justify-between gap-4 sm:justify-end">
                                    <span className="font-medium tabular-nums text-fg">
                                        {formatMinorCurrencyString(charge.price_minor)}
                                    </span>
                                    <button
                                        type="button"
                                        className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                                        disabled={busyId !== null}
                                        onClick={() => void addCharge(charge)}
                                    >
                                        {busyId === charge.source_id ? "Adding…" : "Add to invoice"}
                                    </button>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </main>
            <SiteFooter />
        </div>
    );
}
