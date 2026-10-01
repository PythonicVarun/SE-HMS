import type { BloodGroup, Gender } from "@hms/shared";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { AuthApiError, bloodGroupLabels, genderLabels, signIn, signUp } from "../lib/auth";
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
    gender: Gender | "";
    bloodGroup: BloodGroup | "";
    phone: string;
    address: string;
    emergencyContact: string;
    allergies: string;
    chronicConditions: string;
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
    allergies: "",
    chronicConditions: "",
};

const GENDER_OPTIONS: Gender[] = ["MALE", "FEMALE", "OTHER"];
const BLOOD_GROUP_OPTIONS: BloodGroup[] = [
    "A_POSITIVE",
    "A_NEGATIVE",
    "B_POSITIVE",
    "B_NEGATIVE",
    "AB_POSITIVE",
    "AB_NEGATIVE",
    "O_POSITIVE",
    "O_NEGATIVE",
];

// Nobody registering today was born in the future, and nobody alive is over 130.
const MAX_PATIENT_AGE_YEARS = 130;
const PHONE_PATTERN = /^[0-9+()\-\s]{7,20}$/;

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

function isNotFutureDate(value: string): boolean {
    return new Date(value).getTime() <= Date.now();
}

function isPlausibleBirthDate(value: string): boolean {
    const earliest = new Date();
    earliest.setFullYear(earliest.getFullYear() - MAX_PATIENT_AGE_YEARS);
    return new Date(value).getTime() >= earliest.getTime();
}

function validateForm(values: FormState, mode: AuthMode): FormErrors {
    const errors: FormErrors = {};
    const isSignUp = mode === "sign-up";

    if (isSignUp && values.name.trim().length < 2) {
        errors.name = "Enter your full name.";
    }
    if (!/^\S+@\S+\.\S+$/.test(values.email)) {
        errors.email = "Enter a valid email address.";
    }
    if (isSignUp && values.password.length < 8) {
        errors.password = "Password must be at least 8 characters.";
    } else if (isSignUp && !(/[A-Za-z]/.test(values.password) && /[0-9]/.test(values.password))) {
        errors.password = "Password must contain a letter and a number.";
    } else if (!isSignUp && values.password.length === 0) {
        errors.password = "Enter your password.";
    }
    if (isSignUp && values.password !== values.confirmPassword) {
        errors.confirmPassword = "Passwords do not match.";
    }

    if (!isSignUp) {
        return errors;
    }

    if (values.dateOfBirth.length === 0) {
        errors.dateOfBirth = "Enter your date of birth.";
    } else if (!isNotFutureDate(values.dateOfBirth)) {
        errors.dateOfBirth = "Date of birth cannot be in the future.";
    } else if (!isPlausibleBirthDate(values.dateOfBirth)) {
        errors.dateOfBirth = "Enter a valid date of birth.";
    }

    if (values.gender === "") {
        errors.gender = "Select a gender.";
    }

    if (!PHONE_PATTERN.test(values.phone)) {
        errors.phone = "Enter a valid phone number.";
    }

    return errors;
}

export function AuthForm({ mode }: AuthFormProps): React.ReactNode {
    const [values, setValues] = useState<FormState>(initialFormState);
    const [errors, setErrors] = useState<FormErrors>({});
    const [notice, setNotice] = useState<string | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);
    const [isConfirmPasswordVisible, setIsConfirmPasswordVisible] = useState(false);
    const isSignUp = mode === "sign-up";
    const navigate = useNavigate();

    const updateField = <Field extends keyof FormState>(
        field: Field,
        value: FormState[Field],
    ): void => {
        setValues((currentValues) => ({ ...currentValues, [field]: value }));
        setErrors((currentErrors) => ({ ...currentErrors, [field]: undefined }));
        setNotice(null);
    };

    // "" from an empty optional field is sent as undefined, not as an empty string.
    const trimmedOrUndefined = (value: string): string | undefined => {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : undefined;
    };

    const attemptSignIn = async (email: string, password: string): Promise<void> => {
        setIsSubmitting(true);
        setNotice(null);
        try {
            await signIn(email, password);
            navigate("/dashboard");
        } catch (error) {
            setErrors({});
            if (error instanceof AuthApiError) {
                setNotice(error.message);
            } else if (error instanceof Error) {
                setNotice(error.message);
            } else {
                setNotice("An unexpected error occurred. Please try again.");
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const attemptSignUp = async (current: FormState): Promise<void> => {
        if (current.gender === "") {
            return;
        }

        setIsSubmitting(true);
        setNotice(null);
        try {
            await signUp({
                name: current.name.trim(),
                email: current.email,
                password: current.password,
                date_of_birth: current.dateOfBirth,
                gender: current.gender,
                blood_group: current.bloodGroup === "" ? undefined : current.bloodGroup,
                phone: current.phone.trim(),
                address: trimmedOrUndefined(current.address),
                emergency_contact: trimmedOrUndefined(current.emergencyContact),
                allergies: trimmedOrUndefined(current.allergies),
                chronic_conditions: trimmedOrUndefined(current.chronicConditions),
            });
            navigate("/dashboard");
        } catch (error) {
            setErrors({});
            if (error instanceof AuthApiError) {
                setNotice(
                    error.code === "EMAIL_TAKEN"
                        ? "An account with this email already exists. Try signing in instead."
                        : error.message,
                );
            } else if (error instanceof Error) {
                setNotice(error.message);
            } else {
                setNotice("An unexpected error occurred. Please try again.");
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
        event.preventDefault();
        const nextErrors = validateForm(values, mode);
        setErrors(nextErrors);

        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        if (isSignUp) {
            void attemptSignUp(values);
            return;
        }
        void attemptSignIn(values.email, values.password);
    };

    const fieldClassName = (hasError: boolean): string =>
        `h-10 w-full rounded-lg border bg-surface px-3 text-sm text-fg shadow-xs placeholder:text-fg-subtle ${
            hasError ? "border-danger" : "border-line-strong"
        }`;

    return (
        <main
            className="relative flex min-h-screen content-center items-center bg-canvas px-4 py-8 sm:px-6 sm:py-12"
            data-themed
        >
            <div className="absolute right-4 top-4 z-20 sm:right-6 sm:top-6">
                <ThemeToggle />
            </div>
            <div className={`mx-auto flex w-full flex-col ${isSignUp ? "max-w-2xl" : "max-w-md"}`}>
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
                    <div>
                        <h1 className="text-2xl font-semibold tracking-tight text-fg">
                            {isSignUp ? "Create your account" : "Welcome back"}
                        </h1>
                        <p className="mt-2 text-sm text-fg-muted">
                            {isSignUp
                                ? "Set up your secure HMS patient account to get started."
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
                                <circle cx="12" cy="12" r="9" />
                                <path d="M12 10v5M12 7h.01" />
                            </svg>
                            <p>{notice}</p>
                        </div>
                    )}

                    <form className="mt-6 space-y-6" onSubmit={onSubmit} noValidate>
                        <div className="space-y-4">
                            {isSignUp && (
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
                            )}

                            <div className="space-y-1.5">
                                <label className="text-sm font-medium text-fg" htmlFor="email">
                                    Email address
                                </label>
                                <input
                                    className={fieldClassName(Boolean(errors.email))}
                                    id="email"
                                    name="email"
                                    type="email"
                                    autoComplete="email"
                                    placeholder="john@gmail.com"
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

                            <div className={isSignUp ? "grid gap-4 sm:grid-cols-2" : "space-y-1.5"}>
                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between gap-4">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="password"
                                        >
                                            Password
                                        </label>
                                        {!isSignUp && (
                                            <Link
                                                to="/forgot-password"
                                                className="text-sm font-medium text-primary-soft-fg hover:text-fg"
                                            >
                                                Forgot password?
                                            </Link>
                                        )}
                                        {!isSignUp && (
                                            <button
                                                type="button"
                                                className="text-sm font-medium text-primary-soft-fg hover:text-fg"
                                            >
                                                Forgot password?
                                            </button>
                                        )}
                                    </div>
                                    <div className="relative">
                                        <input
                                            className={`${fieldClassName(Boolean(errors.password))} pr-12`}
                                            id="password"
                                            name="password"
                                            type={isPasswordVisible ? "text" : "password"}
                                            autoComplete={
                                                isSignUp ? "new-password" : "current-password"
                                            }
                                            value={values.password}
                                            onChange={(event) =>
                                                updateField("password", event.target.value)
                                            }
                                            aria-invalid={Boolean(errors.password)}
                                            aria-describedby={
                                                errors.password ? "password-error" : "password-hint"
                                            }
                                        />
                                        <button
                                            type="button"
                                            className="absolute inset-y-0 right-1 inline-flex size-9 items-center justify-center self-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg"
                                            onClick={() => setIsPasswordVisible(!isPasswordVisible)}
                                            aria-label={`${isPasswordVisible ? "Hide" : "Show"} password`}
                                            title={`${isPasswordVisible ? "Hide" : "Show"} password`}
                                        >
                                            <svg
                                                className="size-[18px]"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="1.75"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                aria-hidden="true"
                                            >
                                                {isPasswordVisible ? (
                                                    <>
                                                        <path d="M3 3l18 18" />
                                                        <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                                                        <path d="M9.9 5.2A11 11 0 0 1 12 5c5 0 8.5 4.2 9.5 7a10.8 10.8 0 0 1-3.2 4.5" />
                                                        <path d="M6.2 6.2A11 11 0 0 0 2.5 12c1 2.8 4.5 7 9.5 7a10 10 0 0 0 3.2-.5" />
                                                    </>
                                                ) : (
                                                    <>
                                                        <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
                                                        <circle cx="12" cy="12" r="3" />
                                                    </>
                                                )}
                                            </svg>
                                        </button>
                                    </div>
                                    {errors.password ? (
                                        <p
                                            id="password-error"
                                            className="text-xs text-danger-soft-fg"
                                        >
                                            {errors.password}
                                        </p>
                                    ) : (
                                        isSignUp && (
                                            <p
                                                id="password-hint"
                                                className="text-xs text-fg-subtle"
                                            >
                                                At least 8 characters, with a letter and a number.
                                            </p>
                                        )
                                    )}
                                </div>

                                {isSignUp && (
                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="confirm-password"
                                        >
                                            Confirm password
                                        </label>
                                        <div className="relative">
                                            <input
                                                className={`${fieldClassName(
                                                    Boolean(errors.confirmPassword),
                                                )} pr-12`}
                                                id="confirm-password"
                                                name="confirm-password"
                                                type={
                                                    isConfirmPasswordVisible ? "text" : "password"
                                                }
                                                autoComplete="new-password"
                                                value={values.confirmPassword}
                                                onChange={(event) =>
                                                    updateField(
                                                        "confirmPassword",
                                                        event.target.value,
                                                    )
                                                }
                                                aria-invalid={Boolean(errors.confirmPassword)}
                                                aria-describedby={
                                                    errors.confirmPassword
                                                        ? "confirm-password-error"
                                                        : undefined
                                                }
                                            />
                                            <button
                                                type="button"
                                                className="absolute inset-y-0 right-1 inline-flex size-9 items-center justify-center self-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg"
                                                onClick={() =>
                                                    setIsConfirmPasswordVisible(
                                                        !isConfirmPasswordVisible,
                                                    )
                                                }
                                                aria-label={`${isConfirmPasswordVisible ? "Hide" : "Show"} confirm password`}
                                                title={`${isConfirmPasswordVisible ? "Hide" : "Show"} confirm password`}
                                            >
                                                <svg
                                                    className="size-[18px]"
                                                    viewBox="0 0 24 24"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="1.75"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    aria-hidden="true"
                                                >
                                                    {isConfirmPasswordVisible ? (
                                                        <>
                                                            <path d="M3 3l18 18" />
                                                            <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                                                            <path d="M9.9 5.2A11 11 0 0 1 12 5c5 0 8.5 4.2 9.5 7a10.8 10.8 0 0 1-3.2 4.5" />
                                                            <path d="M6.2 6.2A11 11 0 0 0 2.5 12c1 2.8 4.5 7 9.5 7a10 10 0 0 0 3.2-.5" />
                                                        </>
                                                    ) : (
                                                        <>
                                                            <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
                                                            <circle cx="12" cy="12" r="3" />
                                                        </>
                                                    )}
                                                </svg>
                                            </button>
                                        </div>
                                        {errors.confirmPassword && (
                                            <p
                                                id="confirm-password-error"
                                                className="text-xs text-danger-soft-fg"
                                            >
                                                {errors.confirmPassword}
                                            </p>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {isSignUp && (
                            <div className="space-y-4 border-t border-line pt-6">
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="date-of-birth"
                                        >
                                            Date of birth
                                        </label>
                                        <input
                                            className={fieldClassName(Boolean(errors.dateOfBirth))}
                                            id="date-of-birth"
                                            name="date-of-birth"
                                            type="date"
                                            autoComplete="bday"
                                            value={values.dateOfBirth}
                                            onChange={(event) =>
                                                updateField("dateOfBirth", event.target.value)
                                            }
                                            aria-invalid={Boolean(errors.dateOfBirth)}
                                            aria-describedby={
                                                errors.dateOfBirth
                                                    ? "date-of-birth-error"
                                                    : undefined
                                            }
                                        />
                                        {errors.dateOfBirth && (
                                            <p
                                                id="date-of-birth-error"
                                                className="text-xs text-danger-soft-fg"
                                            >
                                                {errors.dateOfBirth}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="gender"
                                        >
                                            Gender
                                        </label>
                                        <select
                                            className={fieldClassName(Boolean(errors.gender))}
                                            id="gender"
                                            name="gender"
                                            value={values.gender}
                                            onChange={(event) =>
                                                updateField(
                                                    "gender",
                                                    event.target.value as Gender | "",
                                                )
                                            }
                                            aria-invalid={Boolean(errors.gender)}
                                            aria-describedby={
                                                errors.gender ? "gender-error" : undefined
                                            }
                                        >
                                            <option value="">Select gender</option>
                                            {GENDER_OPTIONS.map((option) => (
                                                <option key={option} value={option}>
                                                    {genderLabels[option]}
                                                </option>
                                            ))}
                                        </select>
                                        {errors.gender && (
                                            <p
                                                id="gender-error"
                                                className="text-xs text-danger-soft-fg"
                                            >
                                                {errors.gender}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="phone"
                                        >
                                            Phone number
                                        </label>
                                        <input
                                            className={fieldClassName(Boolean(errors.phone))}
                                            id="phone"
                                            name="phone"
                                            type="tel"
                                            autoComplete="tel"
                                            placeholder="+91 98765 43210"
                                            value={values.phone}
                                            onChange={(event) =>
                                                updateField("phone", event.target.value)
                                            }
                                            aria-invalid={Boolean(errors.phone)}
                                            aria-describedby={
                                                errors.phone ? "phone-error" : undefined
                                            }
                                        />
                                        {errors.phone && (
                                            <p
                                                id="phone-error"
                                                className="text-xs text-danger-soft-fg"
                                            >
                                                {errors.phone}
                                            </p>
                                        )}
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="blood-group"
                                        >
                                            Blood group{" "}
                                            <span className="font-normal text-fg-subtle">
                                                (optional)
                                            </span>
                                        </label>
                                        <select
                                            className={fieldClassName(false)}
                                            id="blood-group"
                                            name="blood-group"
                                            value={values.bloodGroup}
                                            onChange={(event) =>
                                                updateField(
                                                    "bloodGroup",
                                                    event.target.value as BloodGroup | "",
                                                )
                                            }
                                        >
                                            <option value="">Not known</option>
                                            {BLOOD_GROUP_OPTIONS.map((option) => (
                                                <option key={option} value={option}>
                                                    {bloodGroupLabels[option]}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="address"
                                    >
                                        Address{" "}
                                        <span className="font-normal text-fg-subtle">
                                            (optional)
                                        </span>
                                    </label>
                                    <input
                                        className={fieldClassName(false)}
                                        id="address"
                                        name="address"
                                        autoComplete="street-address"
                                        value={values.address}
                                        onChange={(event) =>
                                            updateField("address", event.target.value)
                                        }
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <label
                                        className="text-sm font-medium text-fg"
                                        htmlFor="emergency-contact"
                                    >
                                        Emergency contact{" "}
                                        <span className="font-normal text-fg-subtle">
                                            (optional)
                                        </span>
                                    </label>
                                    <input
                                        className={fieldClassName(false)}
                                        id="emergency-contact"
                                        name="emergency-contact"
                                        placeholder="Name and phone number"
                                        value={values.emergencyContact}
                                        onChange={(event) =>
                                            updateField("emergencyContact", event.target.value)
                                        }
                                    />
                                </div>

                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="allergies"
                                        >
                                            Allergies{" "}
                                            <span className="font-normal text-fg-subtle">
                                                (optional)
                                            </span>
                                        </label>
                                        <textarea
                                            className="min-h-20 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg shadow-xs placeholder:text-fg-subtle"
                                            id="allergies"
                                            name="allergies"
                                            placeholder="e.g. Penicillin"
                                            value={values.allergies}
                                            onChange={(event) =>
                                                updateField("allergies", event.target.value)
                                            }
                                        />
                                    </div>

                                    <div className="space-y-1.5">
                                        <label
                                            className="text-sm font-medium text-fg"
                                            htmlFor="chronic-conditions"
                                        >
                                            Chronic conditions{" "}
                                            <span className="font-normal text-fg-subtle">
                                                (optional)
                                            </span>
                                        </label>
                                        <textarea
                                            className="min-h-20 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-fg shadow-xs placeholder:text-fg-subtle"
                                            id="chronic-conditions"
                                            name="chronic-conditions"
                                            placeholder="e.g. Type 2 diabetes"
                                            value={values.chronicConditions}
                                            onChange={(event) =>
                                                updateField("chronicConditions", event.target.value)
                                            }
                                        />
                                    </div>
                                </div>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={isSubmitting}
                            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active disabled:pointer-events-none disabled:opacity-50"
                        >
                            {isSubmitting
                                ? isSignUp
                                    ? "Creating account..."
                                    : "Signing in..."
                                : isSignUp
                                  ? "Create account"
                                  : "Sign in"}
                        </button>
                    </form>

                    <p className="mt-6 text-center text-sm text-fg-muted">
                        {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
                        <Link
                            className="font-medium text-primary-soft-fg hover:text-fg"
                            to={isSignUp ? "/login" : "/register"}
                        >
                            {isSignUp ? "Sign in" : "Create one"}
                        </Link>
                    </p>
                </section>
            </div>
        </main>
    );
}
