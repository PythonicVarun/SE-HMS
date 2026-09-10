import { type FormEvent, useState } from "react";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import type { Route } from "./+types/contact";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "Contact | HMS" },
        { name: "description", content: "Reach HMS General Hospital's front desk and teams." },
    ];
}

type ContactFormState = {
    name: string;
    email: string;
    phone: string;
    message: string;
};

type ContactFormErrors = Partial<Record<keyof ContactFormState, string>>;

const initialState: ContactFormState = { name: "", email: "", phone: "", message: "" };

function validate(values: ContactFormState): ContactFormErrors {
    const errors: ContactFormErrors = {};
    if (values.name.trim().length < 2) {
        errors.name = "Enter your full name.";
    }
    if (!/^\S+@\S+\.\S+$/.test(values.email)) {
        errors.email = "Enter a valid email address.";
    }
    if (values.phone.trim().length > 0 && !/^\d{10}$/.test(values.phone.trim())) {
        errors.phone = "Enter a valid 10-digit mobile number.";
    }
    if (values.message.trim().length < 10) {
        errors.message = "Say a little more, at least 10 characters.";
    }
    return errors;
}

const contactPoints = [
    ["Front desk", "+91 40 2345 6780", "08:00 – 20:00, every day"],
    ["Appointments", "+91 40 2345 6781", "08:00 – 18:00, Monday to Saturday"],
    ["Emergency", "+91 40 2345 6799", "24 hours"],
] as const;

function fieldClassName(hasError: boolean): string {
    return `h-10 w-full rounded-lg border bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle ${
        hasError ? "border-danger" : "border-line-strong"
    }`;
}

export default function Contact() {
    const [values, setValues] = useState<ContactFormState>(initialState);
    const [errors, setErrors] = useState<ContactFormErrors>({});
    const [submitted, setSubmitted] = useState(false);

    const updateField = (field: keyof ContactFormState, value: string): void => {
        setValues((current) => ({ ...current, [field]: value }));
        setErrors((current) => ({ ...current, [field]: undefined }));
    };

    const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        const nextErrors = validate(values);
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length === 0) {
            setSubmitted(true);
            setValues(initialState);
        }
    };

    return (
        <div className="min-h-screen bg-canvas text-fg">
            <SiteHeader />
            <main className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                    Contact
                </p>
                <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
                    Reach the team behind your care.
                </h1>
                <p className="mt-4 max-w-prose text-sm leading-6 text-fg-muted">
                    For a specific appointment, booking online is faster. For anything else, the
                    front desk or the form below both reach us.
                </p>

                <div className="mt-10 grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
                    <div className="space-y-6">
                        <div className="overflow-hidden rounded-xl border border-line bg-surface">
                            {contactPoints.map(([label, value, hours]) => (
                                <div
                                    className="flex items-start justify-between gap-4 border-b border-line p-4 last:border-b-0"
                                    key={label}
                                >
                                    <div>
                                        <p className="text-sm font-semibold text-fg">{label}</p>
                                        <p className="mt-1 text-xs text-fg-subtle">{hours}</p>
                                    </div>
                                    <p className="font-mono text-sm text-fg">{value}</p>
                                </div>
                            ))}
                        </div>
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <p className="text-sm font-semibold text-fg">Address</p>
                            <p className="mt-2 text-sm leading-6 text-fg-muted">
                                HMS General Hospital
                                <br />
                                18 Residency Road, Banjara Hills
                                <br />
                                Hyderabad, Telangana 500034
                            </p>
                        </div>
                        <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                            <p className="text-sm font-semibold text-fg">Email</p>
                            <p className="mt-2 font-mono text-sm text-fg-muted">
                                care@hms-general.example
                            </p>
                        </div>
                    </div>

                    <section className="rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                        <h2 className="text-lg font-semibold text-fg">Send a message</h2>
                        <p className="mt-1 text-sm text-fg-muted">
                            We usually reply within one business day.
                        </p>

                        {submitted && (
                            <div
                                className="mt-6 flex gap-3 rounded-xl border border-success-line bg-success-soft p-4 text-sm text-success-soft-fg"
                                role="status"
                            >
                                <svg
                                    className="mt-0.5 size-4.5 shrink-0"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="1.75"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    aria-hidden="true"
                                >
                                    <circle cx="12" cy="12" r="9" />
                                    <path d="m8.5 12.5 2.5 2.5 4.5-5" />
                                </svg>
                                <p>
                                    Message captured. This demo has no email backend yet, so nothing
                                    was actually sent.
                                </p>
                            </div>
                        )}

                        <form className="mt-6 space-y-4" onSubmit={onSubmit} noValidate>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-fg" htmlFor="name">
                                        Full name
                                    </label>
                                    <input
                                        className={fieldClassName(Boolean(errors.name))}
                                        id="name"
                                        name="name"
                                        autoComplete="name"
                                        value={values.name}
                                        onChange={(event) =>
                                            updateField("name", event.target.value)
                                        }
                                        aria-invalid={Boolean(errors.name)}
                                        aria-describedby={errors.name ? "name-error" : undefined}
                                    />
                                    {errors.name && (
                                        <p id="name-error" className="text-xs text-danger-soft-fg">
                                            {errors.name}
                                        </p>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-sm font-medium text-fg" htmlFor="phone">
                                        Mobile number
                                    </label>
                                    <input
                                        className={fieldClassName(Boolean(errors.phone))}
                                        id="phone"
                                        name="phone"
                                        type="tel"
                                        placeholder="9876543210"
                                        autoComplete="tel"
                                        value={values.phone}
                                        onChange={(event) =>
                                            updateField("phone", event.target.value)
                                        }
                                        aria-invalid={Boolean(errors.phone)}
                                        aria-describedby={
                                            errors.phone ? "phone-error" : "phone-help"
                                        }
                                    />
                                    {errors.phone ? (
                                        <p id="phone-error" className="text-xs text-danger-soft-fg">
                                            {errors.phone}
                                        </p>
                                    ) : (
                                        <p id="phone-help" className="text-xs text-fg-subtle">
                                            Optional
                                        </p>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium text-fg" htmlFor="email">
                                    Email address
                                </label>
                                <input
                                    className={fieldClassName(Boolean(errors.email))}
                                    id="email"
                                    name="email"
                                    type="email"
                                    placeholder="name@example.com"
                                    autoComplete="email"
                                    value={values.email}
                                    onChange={(event) => updateField("email", event.target.value)}
                                    aria-invalid={Boolean(errors.email)}
                                    aria-describedby={errors.email ? "email-error" : undefined}
                                />
                                {errors.email && (
                                    <p id="email-error" className="text-xs text-danger-soft-fg">
                                        {errors.email}
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium text-fg" htmlFor="message">
                                    Message
                                </label>
                                <textarea
                                    className={`min-h-32 w-full rounded-lg border bg-surface px-3 py-2 text-sm text-fg shadow-xs placeholder:text-fg-subtle ${
                                        errors.message ? "border-danger" : "border-line-strong"
                                    }`}
                                    id="message"
                                    name="message"
                                    value={values.message}
                                    onChange={(event) => updateField("message", event.target.value)}
                                    aria-invalid={Boolean(errors.message)}
                                    aria-describedby={errors.message ? "message-error" : undefined}
                                />
                                {errors.message && (
                                    <p id="message-error" className="text-xs text-danger-soft-fg">
                                        {errors.message}
                                    </p>
                                )}
                            </div>

                            <button
                                type="submit"
                                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active sm:w-auto"
                            >
                                Send message
                            </button>
                        </form>
                    </section>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
