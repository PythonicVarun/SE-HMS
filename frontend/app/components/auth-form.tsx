import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
    type DemoAccount,
    demoAccounts,
    roleLabels,
    signIn,
} from "../lib/mock-auth";
import { ThemeToggle } from "./theme-toggle";

type AuthMode = "sign-in" | "sign-up";

type AuthFormProps = {
    mode: AuthMode;
};

type FormState = {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    dateOfBirth: string;
    gender: string;
    bloodGroup: string;
    phone: string;
    address: string;
    emergencyContact: string;
};

type FormErrors = Partial<Record<keyof FormState, string>>;

const initialFormState: FormState = {
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    dateOfBirth: "",
    gender: "",
    bloodGroup: "",
    phone: "",
    address: "",
    emergencyContact: "",
};

function HospitalMark(): ReactNode {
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

function validateForm(values: FormState, mode: AuthMode): FormErrors {
    const errors: FormErrors = {};

    if (mode === "sign-up" && values.name.trim().length < 2) {
        errors.name = "Enter your full name.";
    }

    if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) {
        errors.email = "Enter a valid email address.";
    }

    if (mode === "sign-up" && values.password.length < 8) {
        errors.password = "Password must be at least 8 characters.";
    } else if (mode === "sign-in" && values.password.length === 0) {
        errors.password = "Enter your password.";
    }

    if (
        mode === "sign-up" &&
        values.password !== values.confirmPassword
    ) {
        errors.confirmPassword = "Passwords do not match.";
    }

    if (mode === "sign-up" && !values.dateOfBirth) {
        errors.dateOfBirth = "Enter your date of birth.";
    }

    if (mode === "sign-up" && !values.gender) {
        errors.gender = "Select your gender.";
    }

    if (
        mode === "sign-up" &&
        values.phone.trim() &&
        !/^[0-9+\-\s()]{7,20}$/.test(values.phone.trim())
    ) {
        errors.phone = "Enter a valid phone number.";
    }

    return errors;
}

export function AuthForm({ mode }: AuthFormProps): ReactNode {
    const [values, setValues] = useState<FormState>(initialFormState);
    const [errors, setErrors] = useState<FormErrors>({});
    const [notice, setNotice] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const isSignUp = mode === "sign-up";
    const navigate = useNavigate();

    const updateField = (
        field: keyof FormState,
        value: string,
    ): void => {
        setValues((currentValues) => ({
            ...currentValues,
            [field]: value,
        }));

        setErrors((currentErrors) => ({
            ...currentErrors,
            [field]: undefined,
        }));

        setNotice(null);
    };

    const attemptSignIn = (
        email: string,
        password: string,
    ): void => {
        const session = signIn(email, password);

        if (session) {
            navigate("/dashboard");
            return;
        }

        setErrors({});
        setNotice(
            "No demo account matches those details. Pick one of the accounts below.",
        );
    };

    const onDemoAccountClick = (
        account: DemoAccount,
    ): void => {
        setValues((current) => ({
            ...current,
            email: account.email,
            password: account.password,
        }));

        attemptSignIn(account.email, account.password);
    };

    const onSubmit = async (
        event: FormEvent<HTMLFormElement>,
    ): Promise<void> => {
        event.preventDefault();

        const nextErrors = validateForm(values, mode);
        setErrors(nextErrors);
        setNotice(null);

        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        // Existing demo login flow.
        if (!isSignUp) {
            attemptSignIn(values.email.trim(), values.password);
            return;
        }

        setIsSubmitting(true);

        try {
            const response = await fetch(
                "http://localhost:4000/auth/register",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        name: values.name.trim(),
                        email: values.email.trim().toLowerCase(),
                        password: values.password,
                        date_of_birth: values.dateOfBirth,
                        gender: values.gender,
                        blood_group:
                            values.bloodGroup || undefined,
                        phone:
                            values.phone.trim() || undefined,
                        address:
                            values.address.trim() || undefined,
                        emergency_contact:
                            values.emergencyContact.trim() ||
                            undefined,
                    }),
                },
            );

            const data: {
                message?: string;
                error?: string;
                patient?: {
                    id: number;
                    mrn: string;
                    name: string;
                };
            } = await response.json();

            if (!response.ok) {
                setNotice(
                    data.error ??
                        data.message ??
                        "Registration failed.",
                );
                return;
            }

            if (data.patient?.mrn) {
                setNotice(
                    `Registration successful. Your Medical Record Number is ${data.patient.mrn}.`,
                );
            } else {
                setNotice(
                    "Registration successful. You can now sign in.",
                );
            }

            setValues(initialFormState);
            setErrors({});
        } catch (error) {
            console.error(
                "Patient registration failed:",
                error,
            );

            setNotice(
                "Unable to connect to the HMS server. Please make sure the backend is running.",
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const fieldClassName = (
        hasError: boolean,
    ): string =>
        `h-10 w-full rounded-lg border bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle ${
            hasError
                ? "border-danger"
                : "border-line-strong"
        }`;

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
                        <span className="block text-lg font-semibold tracking-tight">
                            HMS
                        </span>

                        <span className="block text-xs text-fg-muted">
                            Hospital Management System
                        </span>
                    </span>
                </Link>

                <section className="mt-12 rounded-xl border border-line bg-surface p-5 shadow-xs sm:p-6">
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-fg">
                            {isSignUp
                                ? "Create your account"
                                : "Welcome back"}
                        </h1>

                        <p className="mt-2 text-sm text-fg-muted">
                            {isSignUp
                                ? "Set up your secure HMS account to get started."
                                : "Sign in to continue to the Hospital Management System."}
                        </p>
                    </div>

                    {notice && (
                        <div
                            className="mt-6 flex gap-3 rounded-xl border border-warning-line bg-warning-soft p-4 text-sm text-warning-soft-fg"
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
                                <circle
                                    cx="12"
                                    cy="12"
                                    r="9"
                                />
                                <path d="M12 10v5M12 7h.01" />
                            </svg>

                            <p>{notice}</p>
                        </div>
                    )}

                    <form
                        className="mt-6 space-y-4"
                        onSubmit={onSubmit}
                        noValidate
                    >
                        {isSignUp && (
                            <>
                                {/* Full name */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="name"
                                    >
                                        Full name
                                    </label>

                                    <input
                                        className={fieldClassName(
                                            Boolean(errors.name),
                                        )}
                                        id="name"
                                        name="name"
                                        autoComplete="name"
                                        value={values.name}
                                        onChange={(event) =>
                                            updateField(
                                                "name",
                                                event.target.value,
                                            )
                                        }
                                        aria-invalid={Boolean(
                                            errors.name,
                                        )}
                                        aria-describedby={
                                            errors.name
                                                ? "name-error"
                                                : undefined
                                        }
                                    />

                                    {errors.name && (
                                        <p
                                            id="name-error"
                                            className="text-xs text-danger-soft-fg"
                                        >
                                            {errors.name}
                                        </p>
                                    )}
                                </div>

                                {/* Date of birth */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="date-of-birth"
                                    >
                                        Date of birth
                                    </label>

                                    <input
                                        className={fieldClassName(
                                            Boolean(
                                                errors.dateOfBirth,
                                            ),
                                        )}
                                        id="date-of-birth"
                                        name="date-of-birth"
                                        type="date"
                                        value={
                                            values.dateOfBirth
                                        }
                                        onChange={(event) =>
                                            updateField(
                                                "dateOfBirth",
                                                event.target.value,
                                            )
                                        }
                                        aria-invalid={Boolean(
                                            errors.dateOfBirth,
                                        )}
                                    />

                                    {errors.dateOfBirth && (
                                        <p className="text-xs text-danger-soft-fg">
                                            {
                                                errors.dateOfBirth
                                            }
                                        </p>
                                    )}
                                </div>

                                {/* Gender */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="gender"
                                    >
                                        Gender
                                    </label>

                                    <select
                                        className={fieldClassName(
                                            Boolean(
                                                errors.gender,
                                            ),
                                        )}
                                        id="gender"
                                        name="gender"
                                        value={values.gender}
                                        onChange={(event) =>
                                            updateField(
                                                "gender",
                                                event.target.value,
                                            )
                                        }
                                    >
                                        <option value="">
                                            Select gender
                                        </option>
                                        <option value="MALE">
                                            Male
                                        </option>
                                        <option value="FEMALE">
                                            Female
                                        </option>
                                        <option value="OTHER">
                                            Other
                                        </option>
                                    </select>

                                    {errors.gender && (
                                        <p className="text-xs text-danger-soft-fg">
                                            {errors.gender}
                                        </p>
                                    )}
                                </div>

                                {/* Blood group */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="blood-group"
                                    >
                                        Blood group
                                    </label>

                                    <select
                                        className={fieldClassName(
                                            false,
                                        )}
                                        id="blood-group"
                                        name="blood-group"
                                        value={
                                            values.bloodGroup
                                        }
                                        onChange={(event) =>
                                            updateField(
                                                "bloodGroup",
                                                event.target.value,
                                            )
                                        }
                                    >
                                        <option value="">
                                            Select blood group
                                        </option>
                                        <option value="A_POSITIVE">
                                            A+
                                        </option>
                                        <option value="A_NEGATIVE">
                                            A-
                                        </option>
                                        <option value="B_POSITIVE">
                                            B+
                                        </option>
                                        <option value="B_NEGATIVE">
                                            B-
                                        </option>
                                        <option value="AB_POSITIVE">
                                            AB+
                                        </option>
                                        <option value="AB_NEGATIVE">
                                            AB-
                                        </option>
                                        <option value="O_POSITIVE">
                                            O+
                                        </option>
                                        <option value="O_NEGATIVE">
                                            O-
                                        </option>
                                    </select>
                                </div>

                                {/* Phone */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="phone"
                                    >
                                        Phone
                                    </label>

                                    <input
                                        className={fieldClassName(
                                            Boolean(
                                                errors.phone,
                                            ),
                                        )}
                                        id="phone"
                                        name="phone"
                                        type="tel"
                                        autoComplete="tel"
                                        value={values.phone}
                                        onChange={(event) =>
                                            updateField(
                                                "phone",
                                                event.target.value,
                                            )
                                        }
                                    />

                                    {errors.phone && (
                                        <p className="text-xs text-danger-soft-fg">
                                            {errors.phone}
                                        </p>
                                    )}
                                </div>

                                {/* Address */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="address"
                                    >
                                        Address
                                    </label>

                                    <textarea
                                        className="min-h-20 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg shadow-xs placeholder:text-fg-subtle"
                                        id="address"
                                        name="address"
                                        autoComplete="street-address"
                                        value={values.address}
                                        onChange={(event) =>
                                            updateField(
                                                "address",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </div>

                                {/* Emergency contact */}
                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="emergency-contact"
                                    >
                                        Emergency contact
                                    </label>

                                    <input
                                        className={fieldClassName(
                                            false,
                                        )}
                                        id="emergency-contact"
                                        name="emergency-contact"
                                        type="tel"
                                        value={
                                            values.emergencyContact
                                        }
                                        onChange={(event) =>
                                            updateField(
                                                "emergencyContact",
                                                event.target.value,
                                            )
                                        }
                                    />
                                </div>
                            </>
                        )}

                        {/* Email */}
                        <div className="space-y-1.5">
                            <label
                                className="text-sm font-medium text-fg"
                                htmlFor="email"
                            >
                                Email address
                            </label>

                            <input
                                className={fieldClassName(
                                    Boolean(errors.email),
                                )}
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                placeholder="name@hospital.org"
                                value={values.email}
                                onChange={(event) =>
                                    updateField(
                                        "email",
                                        event.target.value,
                                    )
                                }
                                aria-invalid={Boolean(
                                    errors.email,
                                )}
                                aria-describedby={
                                    errors.email
                                        ? "email-error"
                                        : undefined
                                }
                            />

                            {errors.email && (
                                <p
                                    id="email-error"
                                    className="text-xs text-danger-soft-fg"
                                >
                                    {errors.email}
                                </p>
                            )}
                        </div>

                        {/* Password */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-4">
                                <label
                                    className="text-sm font-medium text-fg"
                                    htmlFor="password"
                                >
                                    Password
                                </label>

                                {!isSignUp && (
                                    <button
                                        type="button"
                                        className="text-sm font-medium text-primary-soft-fg hover:text-fg"
                                    >
                                        Forgot password?
                                    </button>
                                )}
                            </div>

                            <input
                                className={fieldClassName(
                                    Boolean(errors.password),
                                )}
                                id="password"
                                name="password"
                                type="password"
                                autoComplete={
                                    isSignUp
                                        ? "new-password"
                                        : "current-password"
                                }
                                value={values.password}
                                onChange={(event) =>
                                    updateField(
                                        "password",
                                        event.target.value,
                                    )
                                }
                                aria-invalid={Boolean(
                                    errors.password,
                                )}
                                aria-describedby={
                                    errors.password
                                        ? "password-error"
                                        : undefined
                                }
                            />

                            {errors.password && (
                                <p
                                    id="password-error"
                                    className="text-xs text-danger-soft-fg"
                                >
                                    {errors.password}
                                </p>
                            )}
                        </div>

                        {/* Confirm password */}
                        {isSignUp && (
                            <div className="space-y-1.5">
                                <label
                                    className="text-sm font-medium text-fg"
                                    htmlFor="confirm-password"
                                >
                                    Confirm password
                                </label>

                                <input
                                    className={fieldClassName(
                                        Boolean(
                                            errors.confirmPassword,
                                        ),
                                    )}
                                    id="confirm-password"
                                    name="confirm-password"
                                    type="password"
                                    autoComplete="new-password"
                                    value={
                                        values.confirmPassword
                                    }
                                    onChange={(event) =>
                                        updateField(
                                            "confirmPassword",
                                            event.target.value,
                                        )
                                    }
                                    aria-invalid={Boolean(
                                        errors.confirmPassword,
                                    )}
                                    aria-describedby={
                                        errors.confirmPassword
                                            ? "confirm-password-error"
                                            : undefined
                                    }
                                />

                                {errors.confirmPassword && (
                                    <p
                                        id="confirm-password-error"
                                        className="text-xs text-danger-soft-fg"
                                    >
                                        {
                                            errors.confirmPassword
                                        }
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Submit */}
                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {isSubmitting
                                ? "Creating account..."
                                : isSignUp
                                  ? "Create account"
                                  : "Sign in"}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-fg-muted">
                        {isSignUp
                            ? "Already have an account?"
                            : "Don't have an account?"}{" "}
                        <Link
                            className="font-medium text-primary-soft-fg hover:text-fg"
                            to={
                                isSignUp
                                    ? "/login"
                                    : "/register"
                            }
                        >
                            {isSignUp
                                ? "Sign in"
                                : "Create one"}
                        </Link>
                    </p>
                </section>

                {/* Demo accounts remain available only for login */}
                {!isSignUp && (
                    <section className="mt-6 rounded-xl border border-line bg-surface-sunken p-5">
                        <p className="text-sm font-semibold text-fg">
                            Demo accounts
                        </p>

                        <p className="mt-1 text-xs text-fg-muted">
                            Use one of the demo accounts below to
                            preview the application.
                        </p>

                        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {demoAccounts.map((account) => (
                                <button
                                    key={account.email}
                                    type="button"
                                    onClick={() =>
                                        onDemoAccountClick(account)
                                    }
                                    className="rounded-lg border border-line-strong bg-surface px-3 py-2 text-left text-xs font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                                >
                                    {
                                        roleLabels[
                                            account.role
                                        ]
                                    }
                                </button>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </main>
    );
}