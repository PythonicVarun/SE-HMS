// Formatting helpers that follow DESIGN.md section 12: Indian currency grouping, unambiguous
// dates, 24-hour time. Keep every date/currency string in the app flowing through here so a
// format change is a one-file edit.

const currencyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

const wholeCurrencyFormatter = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
});

/** `consultation_fee_minor` and similar columns are stored in paise. */
export function formatMinorCurrency(minorAmount: number): string {
    return currencyFormatter.format(minorAmount / 100);
}

export function formatMinorCurrencyString(minorAmount: string): string {
    const amount = BigInt(minorAmount);
    const absoluteAmount = amount < 0n ? -amount : amount;
    const wholeAmount = wholeCurrencyFormatter.format(absoluteAmount / 100n);
    const fractionalAmount = String(absoluteAmount % 100n).padStart(2, "0");
    return `${amount < 0n ? "-" : ""}${wholeAmount}.${fractionalAmount}`;
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
});

/** `13 Aug 2026`, never the ambiguous `13/08/26`. */
export function formatDate(value: Date | string): string {
    return dateFormatter.format(typeof value === "string" ? new Date(value) : value);
}

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
});

/** 24-hour, no am/pm. */
export function formatTime(value: Date | string): string {
    return timeFormatter.format(typeof value === "string" ? new Date(value) : value);
}

/** `13 Aug 2026, 14:30`. */
export function formatDateTime(value: Date | string): string {
    const date = typeof value === "string" ? new Date(value) : value;
    return `${formatDate(date)}, ${formatTime(date)}`;
}

const DAY_NAMES = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
] as const;

/** `doctor_availability.day_of_week` is 1 (Monday) through 7 (Sunday), per schema.sql. */
export function dayOfWeekLabel(dayOfWeek: number): string {
    return DAY_NAMES[dayOfWeek % 7] ?? "Unknown";
}

export function initials(name: string): string {
    const parts = name.trim().split(/\s+/);
    const first = parts[0]?.[0] ?? "";
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
    return `${first}${last}`.toUpperCase();
}
