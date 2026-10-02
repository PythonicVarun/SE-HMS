import { type FormEvent, useState } from "react";
import { Link } from "react-router";
import { ThemeToggle } from "../components/theme-toggle";
import { AuthApiError, requestPasswordReset } from "../lib/auth";

type FormState = {
    email: string;
};

const initialFormState: FormState = { email: "" };

function HospitalMark(): React.ReactNode {
    return (
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary text-primary-fg shadow-xs">
            <svg
                className="size-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
            >
                <path d="M12 5v14M5 12h14" />
            </svg>
        </span>
    );
}

function MailIcon(): React.ReactNode {
    return (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-soft-fg">
            <svg
                className="size-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3 7 9 6 9-6" />
            </svg>
        </span>
    );
}

export function meta() {
    return [
        { title: "Forgot password | HMS" },
        { name: "description", content: "Reset your Hospital Management System password." },
    ];
}

export default function ForgotPassword(): React.ReactNode {
    const [values, setValues] = useState<FormState>(initialFormState);
    const [error, setError] = useState<string | null>(null);
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const onSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
        event.preventDefault();
        const email = values.email.trim();

        if (!/^\S+@\S+\.\S+$/.test(email)) {
            setError("Enter a valid email address.");
            return;
        }

        setError(null);
        setIsSubmitting(true);
        try {
            await requestPasswordReset(email);
            setIsSubmitted(true);
        } catch (failure) {
            setError(
                failure instanceof AuthApiError
                    ? failure.message
                    : "Unable to send the reset link. Please try again.",
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const updateEmail = (email: string): void => {
        setValues({ email });
        setError(null);
    };

    return (
        <main
            className="relative flex min-h-screen content-center items-center bg-canvas px-4 py-8 sm:px-6 sm:py-12"
            data-themed
        >
            <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
                <ThemeToggle />
            </div>
            <div className="mx-auto flex w-full max-w-md flex-col">
                <Link
                    to="/"
                    className="inline-flex w-fit items-center gap-3 rounded-lg text-fg hover:text-primary-soft-fg"
                    aria-label="HMS home"
                >
                    <HospitalMark />
                    <span>
                        <span className="block text-lg font-semibold tracking-tight">HMS</span>
                        <span className="block text-xs text-fg-muted">
                            Hospital Management System
                        </span>
                    </span>
                </Link>

                <section className="mt-12 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                    {isSubmitted ? (
                        <div className="py-2">
                            <div className="flex items-start gap-4">
                                <MailIcon />
                                <div>
                                    <h1 className="text-2xl font-semibold tracking-tight text-fg">
                                        Check your inbox
                                    </h1>
                                    <p className="mt-2 text-sm leading-6 text-fg-muted">
                                        If an HMS account is associated with {values.email.trim()},
                                        you will receive a password reset link shortly.
                                    </p>
                                </div>
                            </div>
                            <div className="mt-6 rounded-xl border border-line bg-surface-sunken p-4 text-sm text-fg-muted">
                                The link will expire after a short time. Check your spam folder if
                                you do not see the email.
                            </div>
                            <Link
                                to="/login"
                                className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-lg border border-line-strong px-5 text-sm font-medium text-fg transition-colors hover:bg-surface-hover"
                            >
                                Return to sign in
                            </Link>
                        </div>
                    ) : (
                        <>
                            <div>
                                <Link
                                    to="/login"
                                    className="inline-flex items-center gap-2 text-sm font-medium text-primary-soft-fg hover:text-fg"
                                >
                                    <svg
                                        className="size-4"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="m15 18-6-6 6-6" />
                                    </svg>
                                    Back to sign in
                                </Link>
                                <h1 className="mt-8 text-2xl font-semibold tracking-tight text-fg">
                                    Forgot your password?
                                </h1>
                                <p className="mt-2 text-sm leading-6 text-fg-muted">
                                    Enter the email address linked to your HMS account and we will
                                    send you instructions to reset your password.
                                </p>
                            </div>

                            <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-fg" htmlFor="email">
                                        Email address
                                    </label>
                                    <input
                                        className={`h-10 w-full rounded-lg border bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle ${error ? "border-danger" : "border-line-strong"}`}
                                        id="email"
                                        name="email"
                                        type="email"
                                        autoComplete="email"
                                        placeholder="name@hospital.org"
                                        value={values.email}
                                        onChange={(event) => updateEmail(event.target.value)}
                                        aria-invalid={Boolean(error)}
                                        aria-describedby={error ? "email-error" : "email-help"}
                                    />
                                    {error ? (
                                        <p id="email-error" className="text-xs text-danger-soft-fg">
                                            {error}
                                        </p>
                                    ) : (
                                        <p id="email-help" className="text-xs text-fg-subtle">
                                            Use the address you use to sign in.
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="submit"
                                    disabled={isSubmitting}
                                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active disabled:pointer-events-none disabled:opacity-50"
                                >
                                    {isSubmitting ? "Sending..." : "Send reset link"}
                                    <svg
                                        className="size-4"
                                        viewBox="0 0 24 24"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="m5 12 14 0M13 6l6 6-6 6" />
                                    </svg>
                                </button>
                            </form>
                        </>
                    )}
                </section>
            </div>
        </main>
    );
}
