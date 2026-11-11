import type { CreateLabTestRequest, LabTestResponse } from "@hms/shared";
import { type FormEvent, type JSX, useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatMinorCurrencyString } from "../lib/format";
import { createLabTest, deactivateLabTest, fetchLabTests, updateLabTest } from "../lib/lab-tests";

type FormValues = Omit<CreateLabTestRequest, "price_minor"> & { price_minor: string };

const emptyForm = (): FormValues => ({
    code: "",
    name: "",
    sample_type: "",
    price_minor: "",
    reference_range: "",
});

const isAdmin = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";

export function meta() {
    return [{ title: "Lab catalogue | HMS" }];
}

export default function AdminLabTests(): JSX.Element {
    const navigate = useNavigate();
    const [tests, setTests] = useState<LabTestResponse[]>([]);
    const [editingId, setEditingId] = useState<number | null>(null);
    const [form, setForm] = useState<FormValues>(emptyForm);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        const session = getSession();
        if (session === null) navigate("/login", { replace: true });
        else if (!isAdmin(session.role)) navigate("/dashboard", { replace: true });
    }, [navigate]);

    const load = useCallback(async (): Promise<void> => {
        setLoading(true);
        setError(null);
        try {
            setTests(await fetchLabTests());
        } catch (caught: unknown) {
            setError(
                caught instanceof Error ? caught.message : "Unable to load the lab catalogue.",
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const input = {
                ...form,
                price_minor: Number(form.price_minor),
                reference_range: form.reference_range || null,
            };
            if (editingId === null) await createLabTest(input);
            else await updateLabTest(editingId, input);
            setEditingId(null);
            setForm(emptyForm());
            setNotice(editingId === null ? "Lab test added." : "Lab test updated.");
            await load();
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to save the lab test.");
        } finally {
            setBusy(false);
        }
    };

    const edit = (test: LabTestResponse): void => {
        setEditingId(test.id);
        setForm({
            code: test.code,
            name: test.name,
            sample_type: test.sample_type,
            price_minor: test.price_minor,
            reference_range: test.reference_range ?? "",
        });
        setError(null);
        setNotice(null);
    };

    const retire = async (test: LabTestResponse): Promise<void> => {
        if (!window.confirm(`Retire ${test.name} from the active catalogue?`)) return;
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await deactivateLabTest(test.id);
            if (editingId === test.id) {
                setEditingId(null);
                setForm(emptyForm());
            }
            setNotice("Lab test retired. Existing orders are preserved.");
            await load();
        } catch (caught: unknown) {
            setError(caught instanceof Error ? caught.message : "Unable to retire the lab test.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="flex min-h-screen flex-col bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-semibold text-primary">Administration</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight">Lab test catalogue</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Maintain the active tests doctors can order. Prices are entered in paise.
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
                <form
                    onSubmit={(event) => void submit(event)}
                    className="mt-6 grid gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs sm:grid-cols-2 lg:grid-cols-3"
                >
                    <label className="space-y-1 text-sm">
                        Code
                        <input
                            required
                            maxLength={50}
                            value={form.code}
                            onChange={(event) => setForm({ ...form, code: event.target.value })}
                            className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        Test name
                        <input
                            required
                            maxLength={200}
                            value={form.name}
                            onChange={(event) => setForm({ ...form, name: event.target.value })}
                            className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        Sample type
                        <input
                            required
                            maxLength={100}
                            value={form.sample_type}
                            onChange={(event) =>
                                setForm({ ...form, sample_type: event.target.value })
                            }
                            className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                        />
                    </label>
                    <label className="space-y-1 text-sm">
                        Price (paise)
                        <input
                            required
                            type="number"
                            min="0"
                            step="1"
                            value={form.price_minor}
                            onChange={(event) =>
                                setForm({ ...form, price_minor: event.target.value })
                            }
                            className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                        />
                    </label>
                    <label className="space-y-1 text-sm sm:col-span-2">
                        Reference range (optional)
                        <input
                            maxLength={200}
                            value={form.reference_range ?? ""}
                            onChange={(event) =>
                                setForm({ ...form, reference_range: event.target.value })
                            }
                            className="mt-1 h-10 w-full rounded-lg border border-line-strong bg-surface px-3"
                        />
                    </label>
                    <div className="flex flex-wrap items-center gap-2 lg:col-span-3">
                        <button
                            type="submit"
                            disabled={busy}
                            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-60"
                        >
                            {editingId === null ? "Add lab test" : "Save changes"}
                        </button>
                        {editingId !== null && (
                            <button
                                type="button"
                                onClick={() => {
                                    setEditingId(null);
                                    setForm(emptyForm());
                                }}
                                className="rounded-lg border border-line-strong px-4 py-2 text-sm"
                            >
                                Cancel edit
                            </button>
                        )}
                    </div>
                </form>
                <section
                    className="mt-6 overflow-hidden rounded-xl border border-line bg-surface shadow-xs"
                    aria-label="Active lab tests"
                >
                    {loading ? (
                        <p className="p-5 text-sm text-fg-muted" role="status">
                            Loading catalogue…
                        </p>
                    ) : tests.length === 0 ? (
                        <p className="p-5 text-sm text-fg-muted">No active lab tests.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[720px] text-left text-sm">
                                <thead className="bg-surface-sunken text-xs uppercase text-fg-subtle">
                                    <tr>
                                        <th className="px-4 py-3">Code / test</th>
                                        <th className="px-4 py-3">Sample</th>
                                        <th className="px-4 py-3">Reference range</th>
                                        <th className="px-4 py-3 text-right">Price</th>
                                        <th className="px-4 py-3">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tests.map((test) => (
                                        <tr key={test.id} className="border-t border-line">
                                            <td className="px-4 py-3">
                                                <span className="font-mono text-xs">
                                                    {test.code}
                                                </span>
                                                <span className="block font-medium">
                                                    {test.name}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">{test.sample_type}</td>
                                            <td className="px-4 py-3">
                                                {test.reference_range ?? "—"}
                                            </td>
                                            <td className="px-4 py-3 text-right tabular-nums">
                                                {formatMinorCurrencyString(test.price_minor)}
                                            </td>
                                            <td className="space-x-3 px-4 py-3">
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => edit(test)}
                                                    className="font-medium text-primary hover:underline"
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => void retire(test)}
                                                    className="font-medium text-danger-soft-fg hover:underline"
                                                >
                                                    Retire
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            </main>
            <SiteFooter />
        </div>
    );
}
