import type { CreateLabTestRequest, LabTestResponse } from "@hms/shared";
import { type FormEvent, type JSX, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { getSession } from "../lib/auth";
import { formatMinorCurrencyString } from "../lib/format";
import { createLabTest, deactivateLabTest, fetchLabTests, updateLabTest } from "../lib/lab";
import type { Route } from "./+types/admin.lab-tests";

export function meta(_args: Route.MetaArgs) {
    return [{ title: "Lab test catalogue | HMS" }];
}

type TestForm = {
    code: string;
    name: string;
    sample_type: string;
    price: string;
    reference_range: string;
};
const emptyForm: TestForm = {
    code: "",
    name: "",
    sample_type: "",
    price: "",
    reference_range: "",
};

const isAdmin = (role: string): boolean => role === "ADMIN" || role === "SUPER_ADMIN";

export default function AdminLabTests(): JSX.Element {
    const navigate = useNavigate();
    const [tests, setTests] = useState<LabTestResponse[]>([]);
    const [form, setForm] = useState<TestForm>(emptyForm);
    const [editingId, setEditingId] = useState<number | null>(null);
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
        if (!isAdmin(session.role)) {
            navigate("/dashboard", { replace: true });
            return;
        }
        void fetchLabTests()
            .then((result) => setTests(result.tests))
            .catch((caught: unknown) =>
                setError(
                    caught instanceof Error ? caught.message : "Unable to load the catalogue.",
                ),
            )
            .finally(() => setLoading(false));
    }, [navigate]);

    const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        const price = Number(form.price);
        if (!Number.isSafeInteger(price) || price < 0) {
            setError("Enter a whole price in rupees.");
            return;
        }
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            const input: CreateLabTestRequest = {
                code: form.code,
                name: form.name,
                sample_type: form.sample_type,
                price_minor: price * 100,
                reference_range: form.reference_range || null,
            };
            const result: LabTestResponse =
                editingId === null
                    ? await createLabTest(input)
                    : await updateLabTest(editingId, input);
            setTests((current) =>
                editingId === null
                    ? [...current, result].sort((a, b) => a.code.localeCompare(b.code))
                    : current.map((test) => (test.id === editingId ? result : test)),
            );
            setForm(emptyForm);
            setEditingId(null);
            setNotice(editingId === null ? "Lab test added." : "Lab test updated.");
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
            price: String(Number(test.price_minor) / 100),
            reference_range: test.reference_range ?? "",
        });
        setError(null);
        setNotice(null);
    };

    const deactivate = async (test: LabTestResponse): Promise<void> => {
        if (!window.confirm(`Deactivate ${test.name}? Existing results remain available.`)) return;
        setBusy(true);
        try {
            await deactivateLabTest(test.id);
            setTests((current) => current.filter((item) => item.id !== test.id));
            setNotice("Lab test deactivated.");
        } catch (caught: unknown) {
            setError(
                caught instanceof Error ? caught.message : "Unable to deactivate the lab test.",
            );
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
                <p className="text-sm font-medium text-primary">Admin</p>
                <h1 className="mt-2 text-2xl font-semibold tracking-tight">Lab test catalogue</h1>
                <p className="mt-2 text-sm text-fg-muted">
                    Maintain active tests, sample types, prices, and reference ranges.
                </p>
                {(error !== null || notice !== null) && (
                    <p
                        className={`mt-4 rounded-xl border p-4 text-sm ${error !== null ? "border-danger-line bg-danger-soft text-danger-soft-fg" : "border-success-line bg-success-soft text-success-soft-fg"}`}
                        role={error !== null ? "alert" : "status"}
                    >
                        {error ?? notice}
                    </p>
                )}
                <section className="mt-6 rounded-xl border border-line bg-surface p-5 shadow-xs">
                    <h2 className="text-sm font-semibold">
                        {editingId === null ? "Add test" : "Edit test"}
                    </h2>
                    <form
                        className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
                        onSubmit={submit}
                    >
                        {(["code", "name", "sample_type", "price", "reference_range"] as const).map(
                            (field) => (
                                <label key={field} className="space-y-1.5">
                                    <span className="text-sm font-medium text-fg">
                                        {field === "sample_type"
                                            ? "Sample type"
                                            : field === "reference_range"
                                              ? "Reference range"
                                              : field === "price"
                                                ? "Price (₹)"
                                                : field[0].toUpperCase() + field.slice(1)}
                                    </span>
                                    <input
                                        required={field !== "reference_range"}
                                        type={field === "price" ? "number" : "text"}
                                        min={field === "price" ? "0" : undefined}
                                        value={form[field]}
                                        onChange={(event) =>
                                            setForm((current) => ({
                                                ...current,
                                                [field]: event.target.value,
                                            }))
                                        }
                                        className="h-9 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg placeholder:text-fg-subtle"
                                    />
                                </label>
                            ),
                        )}
                        <div className="flex items-end gap-2">
                            <button
                                type="submit"
                                disabled={busy}
                                className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                {busy
                                    ? "Saving…"
                                    : editingId === null
                                      ? "Add test"
                                      : "Save changes"}
                            </button>
                            {editingId !== null && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setEditingId(null);
                                        setForm(emptyForm);
                                    }}
                                    className="inline-flex h-9 items-center justify-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-hover"
                                >
                                    Cancel
                                </button>
                            )}
                        </div>
                    </form>
                </section>
                <section className="mt-6">
                    <h2 className="mb-3 text-sm font-semibold">Active tests</h2>
                    {loading ? (
                        <div
                            className="h-48 animate-pulse rounded-xl bg-line"
                            role="status"
                            aria-label="Loading lab tests"
                        />
                    ) : tests.length === 0 ? (
                        <p className="rounded-xl border border-line bg-surface p-6 text-sm text-fg-muted">
                            No lab tests in the catalogue.
                        </p>
                    ) : (
                        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-surface-sunken text-xs font-medium uppercase tracking-wide text-fg-subtle">
                                    <tr>
                                        <th className="px-4 py-2.5">Code</th>
                                        <th className="px-4 py-2.5">Test</th>
                                        <th className="px-4 py-2.5">Sample</th>
                                        <th className="px-4 py-2.5">Price</th>
                                        <th className="px-4 py-2.5 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tests.map((test) => (
                                        <tr
                                            key={test.id}
                                            className="border-t border-line hover:bg-surface-hover"
                                        >
                                            <td className="px-4 py-3 font-mono text-xs">
                                                {test.code}
                                            </td>
                                            <td className="px-4 py-3 font-medium">
                                                {test.name}
                                                <span className="block text-xs text-fg-muted">
                                                    {test.reference_range ?? "No reference range"}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3">{test.sample_type}</td>
                                            <td className="px-4 py-3 tabular-nums">
                                                {formatMinorCurrencyString(test.price_minor)}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <button
                                                    type="button"
                                                    onClick={() => edit(test)}
                                                    className="mr-3 text-primary hover:underline"
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() => void deactivate(test)}
                                                    className="text-danger-soft-fg hover:underline disabled:opacity-50"
                                                >
                                                    Deactivate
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
