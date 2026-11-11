// @ts-expect-error Bun's test module is available when running the test with Bun.
import { afterEach, describe, expect, mock, test } from "bun:test";
import {
    bookAppointment,
    cancelAppointment,
    fetchAvailableAppointmentSlots,
    rescheduleAppointment,
} from "../lib/appointments";
import { getBookingValidationError } from "./book-appointment";

describe("appointment booking validation", () => {
    test("requires a doctor, date, slot, and sufficiently detailed reason", () => {
        expect(
            getBookingValidationError({
                doctorSelected: false,
                dateSelected: true,
                slotSelected: true,
                reason: "Review",
            }),
        ).toBe("Select a doctor before booking.");
        expect(
            getBookingValidationError({
                doctorSelected: true,
                dateSelected: false,
                slotSelected: true,
                reason: "Review",
            }),
        ).toBe("Select a date before booking.");
        expect(
            getBookingValidationError({
                doctorSelected: true,
                dateSelected: true,
                slotSelected: false,
                reason: "Review",
            }),
        ).toBe("Select an available time before booking.");
        expect(
            getBookingValidationError({
                doctorSelected: true,
                dateSelected: true,
                slotSelected: true,
                reason: "  no ",
            }),
        ).toBe("Enter a reason with at least 5 characters.");
    });

    test("accepts a complete booking selection", () => {
        expect(
            getBookingValidationError({
                doctorSelected: true,
                dateSelected: true,
                slotSelected: true,
                reason: "Routine review",
            }),
        ).toBeNull();
    });
});

describe("appointment API client", () => {
    afterEach(() => {
        mock.restore();
    });

    test("books a valid appointment and sends the canonical request shape", async () => {
        const fetchMock = mock(() =>
            Promise.resolve(
                new Response(
                    JSON.stringify({
                        id: 7,
                        startsAt: "2099-01-05T04:30:00.000Z",
                        endsAt: "2099-01-05T05:00:00.000Z",
                        status: "BOOKED",
                    }),
                    { status: 201, headers: { "content-type": "application/json" } },
                ),
            ),
        );
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        const result = await bookAppointment({
            patientId: 3,
            doctorId: 4,
            startsAt: "2099-01-05T04:30:00.000Z",
            reason: "Routine review",
        });

        expect(result.id).toBe(7);
        const request = fetchMock.mock.calls[0]?.[1] as RequestInit;
        expect(JSON.parse(String(request.body))).toEqual({
            patientId: 3,
            doctorId: 4,
            startsAt: "2099-01-05T04:30:00.000Z",
            reason: "Routine review",
        });
    });

    test("surfaces API errors when a slot is unavailable", async () => {
        globalThis.fetch = mock(() =>
            Promise.resolve(
                new Response(
                    JSON.stringify({
                        error: { code: "SLOT_UNAVAILABLE", message: "Slot is taken" },
                    }),
                    { status: 409, headers: { "content-type": "application/json" } },
                ),
            ),
        ) as typeof globalThis.fetch;

        await expect(
            bookAppointment({
                patientId: 3,
                doctorId: 4,
                startsAt: "2099-01-05T04:30:00.000Z",
                reason: "Routine review",
            }),
        ).rejects.toThrow("Slot is taken");
    });

    test("only exposes slots returned by the availability API", async () => {
        globalThis.fetch = mock(() =>
            Promise.resolve(
                new Response(
                    JSON.stringify({
                        slots: [
                            {
                                startsAt: "2099-01-05T04:30:00.000Z",
                                endsAt: "2099-01-05T05:00:00.000Z",
                            },
                        ],
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                ),
            ),
        ) as typeof globalThis.fetch;

        const result = await fetchAvailableAppointmentSlots(4, "2099-01-05");
        expect(result.slots).toHaveLength(1);
        expect(result.slots[0]?.startsAt).toBe("2099-01-05T04:30:00.000Z");
    });

    test("sends cancellation and rescheduling requests to the lifecycle endpoints", async () => {
        const fetchMock = mock(() =>
            Promise.resolve(
                new Response(
                    JSON.stringify({
                        id: 7,
                        startsAt: "2099-01-05T04:30:00.000Z",
                        endsAt: "2099-01-05T05:00:00.000Z",
                        status: "BOOKED",
                        rescheduledFromId: 7,
                    }),
                    { status: 200, headers: { "content-type": "application/json" } },
                ),
            ),
        );
        globalThis.fetch = fetchMock as typeof globalThis.fetch;

        await cancelAppointment(7, "Schedule conflict");
        await rescheduleAppointment(7, 4, "2099-01-05T04:30:00.000Z");

        expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
            reason: "Schedule conflict",
        });
        expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
            doctorId: 4,
            startsAt: "2099-01-05T04:30:00.000Z",
        });
    });
});
