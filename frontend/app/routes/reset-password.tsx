import { type FormEvent, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ThemeToggle } from "../components/theme-toggle";
import { AuthApiError, submitPasswordReset } from "../lib/auth";

export function meta() {
    return [
        { title: "Reset password | HMS" },
        { name: "description", content: "Choose a new password for your HMS account." },
    ];
}

export default function ResetPassword(): React.ReactNode {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token") ?? "";
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isComplete, setIsComplete] = useState(false);

    const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        if (!token) {
            setError("This reset link is missing its token. Request a new link.");
            return;
        }
        if (password.length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }
        setError(null);
        setIsSubmitting(true);
        void submitPasswordReset(token, password)
            .then(() => setIsComplete(true))
            .catch((failure: unknown) => {
                setError(
                    failure instanceof AuthApiError
                        ? failure.message
                        : "Unable to reset the password. Request a new link and try again.",
                );
            })
            .finally(() => setIsSubmitting(false));
    };

    const inputClass =
        "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle";

    return (
        <main
            className="relative flex min-h-screen content-center items-center bg-canvas px-4 py-8 sm:px-6 sm:py-12"
            data-themed
        >
            <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
                <ThemeToggle />
            </div>
            <section className="mx-auto w-full max-w-md rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                <Link
                    to="/login"
                    className="text-sm font-medium text-primary-soft-fg hover:text-fg"
                >
                    HMS · Sign in
                </Link>
                {isComplete ? (
                    <div className="mt-8">
                        <h1 className="text-2xl font-semibold tracking-tight text-fg">
                            Password updated
                        </h1>
                        <p className="mt-2 text-sm leading-6 text-fg-muted">
                            Your password has been changed. Sign in with your new password.
                        </p>
                        <Link
                            to="/login"
                            className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
                        >
                            Return to sign in
                        </Link>
                    </div>
                ) : (
                    <>
                        <h1 className="mt-8 text-2xl font-semibold tracking-tight text-fg">
                            Choose a new password
                        </h1>
                        <p className="mt-2 text-sm leading-6 text-fg-muted">
                            Use at least 8 characters for your new password.
                        </p>
                        {error && (
                            <p
                                className="mt-5 rounded-lg border border-danger-line bg-danger-soft p-3 text-sm text-danger-soft-fg"
                                role="alert"
                            >
                                {error}
                            </p>
                        )}
                        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
                            <div className="space-y-1.5">
                                <label
                                    className="text-sm font-medium text-fg"
                                    htmlFor="new-password"
                                >
                                    New password
                                </label>
                                <input
                                    className={inputClass}
                                    id="new-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={password}
                                    onChange={(event) => setPassword(event.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label
                                    className="text-sm font-medium text-fg"
                                    htmlFor="confirm-password"
                                >
                                    Confirm password
                                </label>
                                <input
                                    className={inputClass}
                                    id="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={confirmPassword}
                                    onChange={(event) => setConfirmPassword(event.target.value)}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={isSubmitting}
                                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-50"
                            >
                                {isSubmitting ? "Updating..." : "Update password"}
                            </button>
                        </form>
                    </>
                )}
            </section>
        </main>
    );
}
