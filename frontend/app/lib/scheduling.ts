import type { DoctorAvailabilityResponse, PublicDoctorLeaveResponse } from "@hms/shared";

export type DaySlots = {
    isoDate: string;
    weekdayLabel: string;
    dateLabel: string;
    slots: string[];
};

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** `doctor_availability.day_of_week` is 1 (Monday) through 7 (Sunday). `Date#getDay` is 0-6, Sunday first. */
function schemaDayOfWeek(date: Date): number {
    const jsDay = date.getUTCDay();
    return jsDay === 0 ? 7 : jsDay;
}

function addMinutes(time: string, minutes: number): string {
    const [hours, mins] = time.split(":").map(Number);
    const total = hours * 60 + mins + minutes;
    const nextHours = Math.floor(total / 60) % 24;
    const nextMins = total % 60;
    return `${String(nextHours).padStart(2, "0")}:${String(nextMins).padStart(2, "0")}`;
}

function isWithinLeave(isoDate: string, leave: readonly PublicDoctorLeaveResponse[]): boolean {
    return leave.some((range) => isoDate >= range.start_date && isoDate <= range.end_date);
}

/**
 * Walks forward from tomorrow, generating slots for each day that has a matching weekly
 * availability window and isn't covered by leave. Stops once `daysWithSlots` matching days are
 * found, looking at most `maxLookaheadDays` ahead.
 */
export function upcomingSlots(
    availability: readonly DoctorAvailabilityResponse[],
    leave: readonly PublicDoctorLeaveResponse[],
    daysWithSlots = 6,
    maxLookaheadDays = 21,
): DaySlots[] {
    const result: DaySlots[] = [];
    const today = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(new Date());
    const [year, month, dayOfMonth] = today.split("-").map(Number);

    for (let offset = 1; offset <= maxLookaheadDays && result.length < daysWithSlots; offset++) {
        const date = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (dayOfMonth ?? 1) + offset));
        const isoDate = date.toISOString().slice(0, 10);

        if (isWithinLeave(isoDate, leave)) {
            continue;
        }

        const dayOfWeek = schemaDayOfWeek(date);
        const windows = availability.filter(
            (slot) =>
                slot.day_of_week === dayOfWeek &&
                slot.valid_from <= isoDate &&
                (slot.valid_to === null || slot.valid_to >= isoDate),
        );
        if (windows.length === 0) {
            continue;
        }

        const slots: string[] = [];
        for (const window of windows) {
            let cursor = window.start_time;
            while (addMinutes(cursor, window.slot_duration_min) <= window.end_time) {
                slots.push(cursor);
                cursor = addMinutes(cursor, window.slot_duration_min);
            }
        }
        if (slots.length === 0) {
            continue;
        }

        result.push({
            isoDate,
            weekdayLabel: WEEKDAY_SHORT[date.getUTCDay()],
            dateLabel: date.toLocaleDateString("en-GB", {
                day: "2-digit",
                month: "short",
                timeZone: "UTC",
            }),
            slots,
        });
    }

    return result;
}
