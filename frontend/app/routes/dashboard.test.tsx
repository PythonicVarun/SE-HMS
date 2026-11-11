// @ts-expect-error Bun's test module is available when running the test with Bun.
import { describe, expect, test } from "bun:test";
import type { PatientProfileResponse, RoleDashboardResponse } from "@hms/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { DashboardErrorState, DoctorDashboard, LoadingState, PatientDashboard } from "./dashboard";

const profile = (overrides: Partial<PatientProfileResponse> = {}): PatientProfileResponse => ({
    patient: {
        id: 1,
        mrn: "MRN-0001",
        name: "Synthetic Patient",
        date_of_birth: "1990-01-01",
        gender: "OTHER",
        blood_group: null,
        phone: "9000000000",
        address: null,
        emergency_contact: null,
        allergies: null,
        chronic_conditions: null,
    },
    permissions: { clinical: true, billing: true },
    appointments: [
        {
            id: 11,
            starts_at: "2099-01-15T10:00:00.000Z",
            ends_at: "2099-01-15T10:30:00.000Z",
            status: "BOOKED",
            doctor_id: 7,
            doctor_name: "Dr. Synthetic",
        },
    ],
    consultations: [
        {
            id: 21,
            chief_complaint: "Routine review",
            findings: null,
            diagnosis: null,
            advice: null,
            follow_up_date: null,
            completed_at: "2099-01-01T10:00:00.000Z",
            prescription_id: 31,
            prescription: {
                issued_at: "2099-01-01T10:00:00.000Z",
                items: [
                    {
                        id: 41,
                        drug_name: "Synthetic medicine",
                        strength: "10 mg",
                        dose: "1 tablet",
                        frequency: "Once daily",
                        duration_days: 5,
                        instructions: "After food",
                    },
                ],
            },
        },
    ],
    lab_reports: [
        {
            id: 51,
            status: "ORDERED",
            ordered_at: "2099-01-02T10:00:00.000Z",
            items: [
                {
                    test_name: "Synthetic blood test",
                    value: null,
                    unit: null,
                    reference_range: null,
                    abnormal_flag: false,
                    report_file_url: null,
                },
            ],
        },
    ],
    invoices: [
        {
            id: 61,
            number: "INV-0001",
            status: "ISSUED",
            total_minor: "125050",
            issued_at: "2099-01-01T10:00:00.000Z",
            items: [],
            payments: [{ amount_minor: "25050", method: "CASH", received_at: "2099-01-02" }],
        },
    ],
    ...overrides,
});

const doctorDashboard = (
    overrides: Partial<Extract<RoleDashboardResponse, { role: "DOCTOR" }>> = {},
): Extract<RoleDashboardResponse, { role: "DOCTOR" }> => ({
    role: "DOCTOR",
    today_appointments: [
        {
            id: 1,
            starts_at: "2099-01-15T10:00:00.000Z",
            status: "BOOKED",
            patient_name: "Waiting Patient",
            doctor_name: "Assigned Doctor",
        },
    ],
    week_appointments: [],
    checked_in: [
        {
            id: 2,
            starts_at: "2099-01-15T09:00:00.000Z",
            status: "CHECKED_IN",
            patient_name: "Checked In Patient",
            doctor_name: "Assigned Doctor",
        },
    ],
    follow_ups_due: [{ consultation_id: 3, patient_name: "Follow-up Patient" }],
    pending_lab_results: 2,
    ...overrides,
});

const renderDoctorDashboard = (
    dashboard: Extract<RoleDashboardResponse, { role: "DOCTOR" }>,
): string =>
    renderToStaticMarkup(
        <StaticRouter location="/">
            <DoctorDashboard dashboard={dashboard} />
        </StaticRouter>,
    );

describe("patient dashboard presentation", () => {
    test("renders the dashboard, appointment, prescription, pending lab, and balance data", () => {
        const html = renderToStaticMarkup(<PatientDashboard profile={profile()} />);

        expect(html).toContain("Upcoming appointments");
        expect(html).toContain("Dr. Synthetic");
        expect(html).toContain("Synthetic medicine");
        expect(html).toContain("Synthetic blood test");
        expect(html).toContain("₹1,000.00");
    });

    test("renders the empty appointment state", () => {
        const html = renderToStaticMarkup(
            <PatientDashboard profile={profile({ appointments: [] })} />,
        );

        expect(html).toContain("No upcoming appointments.");
    });

    test("does not render another patient's data", () => {
        const html = renderToStaticMarkup(
            <PatientDashboard
                profile={profile({ patient: { ...profile().patient, name: "Patient A" } })}
            />,
        );

        expect(html).toContain("Dr. Synthetic");
        expect(html).not.toContain("Patient B");
    });

    test("uses mobile-safe responsive layout classes", () => {
        const html = renderToStaticMarkup(<PatientDashboard profile={profile()} />);

        expect(html).toContain("grid gap-4 md:grid-cols-2");
        expect(html).toContain("flex flex-wrap");
    });
});

describe("doctor dashboard presentation", () => {
    test("renders today's schedule, checked-in count, pending labs, and follow-ups", () => {
        const html = renderDoctorDashboard(doctorDashboard());

        expect(html).toContain("Today’s schedule");
        expect(html).toContain("Waiting Patient");
        expect(html).toContain("Checked in");
        expect(html).toContain("Lab results pending review");
        expect(html).toContain("Follow-up Patient");
    });

    test("renders an empty schedule state", () => {
        const html = renderDoctorDashboard(doctorDashboard({ today_appointments: [] }));

        expect(html).toContain("No appointments scheduled today.");
    });

    test("renders only the assigned doctor's supplied schedule", () => {
        const html = renderDoctorDashboard(
            doctorDashboard({
                today_appointments: [
                    {
                        id: 1,
                        starts_at: "2099-01-15T10:00:00.000Z",
                        status: "BOOKED",
                        patient_name: "Assigned Patient",
                        doctor_name: "Assigned Doctor",
                    },
                ],
            }),
        );

        expect(html).toContain("Assigned Patient");
        expect(html).not.toContain("Other Doctor Patient");
    });

    test("renders consultation links for follow-ups", () => {
        const html = renderDoctorDashboard(doctorDashboard());

        expect(html).toContain('href="/consultations/3"');
    });

    test("keeps the dashboard responsive at 360px and theme-neutral", () => {
        const html = renderDoctorDashboard(doctorDashboard());

        expect(html).toContain("sm:grid-cols-2");
        expect(html).toContain("lg:grid-cols-4");
        expect(html).toContain("bg-surface");
        expect(html).not.toContain("dark:");
    });
});

describe("dashboard loading and errors", () => {
    test("renders loading state while dashboard data is fetched", () => {
        const html = renderToStaticMarkup(<LoadingState />);

        expect(html).toContain('aria-label="Loading dashboard"');
        expect(html).toContain("Loading dashboard data");
    });

    test("renders API error state", () => {
        const html = renderToStaticMarkup(<DashboardErrorState message="Dashboard unavailable" />);

        expect(html).toContain('role="alert"');
        expect(html).toContain("Dashboard unavailable");
    });

    test("renders accessible dashboard links and keyboard-safe buttons", () => {
        const html = renderDoctorDashboard(doctorDashboard());
        const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map((match) => match[0]);

        expect(html).toContain("Today’s schedule");
        expect(html).toContain("Follow-ups due today");
        expect(html).toContain('href="/consultations/3"');
        expect(buttons.every((button) => /\btype="[^"]+"/.test(button))).toBe(true);
        expect(html).not.toContain('tabIndex="-1"');
        expect(html).not.toContain("dark:");
    });
});
