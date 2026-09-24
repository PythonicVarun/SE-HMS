import type { DoctorAvailability, DoctorLeave } from "./placeholder-data";

export type DaySlots = {
    isoDate: string;
    weekdayLabel: string;
    dateLabel: string;
    slots: string[];
};

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** `doctor_availability.day_of_week` is 1 (Monday) through 7 (Sunday). `Date#getDay` is 0-6, Sunday first. */
function schemaDayOfWeek(date: Date): number {
    const jsDay = date.getDay();
    return jsDay === 0 ? 7 : jsDay;
}

function addMinutes(time: string, minutes: number): string {
    const [hours, mins] = time.split(":").map(Number);
    const total = hours * 60 + mins + minutes;
    const nextHours = Math.floor(total / 60) % 24;
    const nextMins = total % 60;
    return `${String(nextHours).padStart(2, "0")}:${String(nextMins).padStart(2, "0")}`;
}

function isWithinLeave(isoDate: string, leave: DoctorLeave | undefined): boolean {
    if (!leave) {
        return false;
    }
    return isoDate >= leave.startDate && isoDate <= leave.endDate;
}

/**
 * Walks forward from tomorrow, generating slots for each day that has a matching weekly
 * availability window and isn't covered by leave. Stops once `daysWithSlots` matching days are
 * found, looking at most `maxLookaheadDays` ahead.
 */
export function upcomingSlots(
    availability: DoctorAvailability[],
    leave: DoctorLeave | undefined,
    daysWithSlots = 6,
    maxLookaheadDays = 21,
): DaySlots[] {
    const result: DaySlots[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    for (let offset = 1; offset <= maxLookaheadDays && result.length < daysWithSlots; offset++) {
        const date = new Date(today);
        date.setDate(date.getDate() + offset);
        const isoDate = date.toISOString().slice(0, 10);

        if (isWithinLeave(isoDate, leave)) {
            continue;
        }

        const dayOfWeek = schemaDayOfWeek(date);
        const windows = availability.filter((slot) => slot.dayOfWeek === dayOfWeek);
        if (windows.length === 0) {
            continue;
        }

        const slots: string[] = [];
        for (const window of windows) {
            let cursor = window.startTime;
            while (cursor < window.endTime) {
                slots.push(cursor);
                cursor = addMinutes(cursor, window.slotDurationMin);
            }
        }
        if (slots.length === 0) {
            continue;
        }

        result.push({
            isoDate,
            weekdayLabel: WEEKDAY_SHORT[date.getDay()],
            dateLabel: date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" }),
            slots,
        });
    }

    return result;
}
