const DEFAULT_BOOKING_HORIZON_DAYS = 90;
const DEFAULT_CANCELLATION_CUTOFF_HOURS = 24;

export interface AppointmentConfig {
    bookingHorizonDays: number;
    cancellationCutoffHours: number;
}

export const DEFAULT_APPOINTMENT_CONFIG: AppointmentConfig = {
    bookingHorizonDays: DEFAULT_BOOKING_HORIZON_DAYS,
    cancellationCutoffHours: DEFAULT_CANCELLATION_CUTOFF_HOURS,
};

const positiveInteger = (name: string, value: string | undefined, fallback: number): number => {
    if (value === undefined) {
        return fallback;
    }

    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 0) {
        throw new Error(`${name} must be a non-negative integer, got "${value}"`);
    }

    return parsed;
};

export const loadAppointmentConfig = (): AppointmentConfig => ({
    bookingHorizonDays: positiveInteger(
        "APPOINTMENT_BOOKING_HORIZON_DAYS",
        process.env.APPOINTMENT_BOOKING_HORIZON_DAYS,
        DEFAULT_BOOKING_HORIZON_DAYS,
    ),
    cancellationCutoffHours: positiveInteger(
        "APPOINTMENT_CANCELLATION_CUTOFF_HOURS",
        process.env.APPOINTMENT_CANCELLATION_CUTOFF_HOURS,
        DEFAULT_CANCELLATION_CUTOFF_HOURS,
    ),
});
