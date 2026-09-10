import { Link } from "react-router";
import { SiteFooter } from "../components/site-footer";
import { BarChart, StatCard, StatusBreakdown } from "../components/stat-charts";
import { ThemeToggle } from "../components/theme-toggle";
import { formatMinorCurrency } from "../lib/format";
import {
    liveCounters,
    todayAppointmentsByStatus,
    wardOccupancy,
    weeklyAppointmentVolume,
    weeklyCollectionsMinor,
} from "../lib/placeholder-data";
import type { Route } from "./+types/home";

export function meta(_args: Route.MetaArgs) {
    return [
        { title: "HMS - Hospital Management System" },
        {
            name: "description",
            content: "A calm, connected workspace for every hospital team.",
        },
    ];
}

// Data array for the workflow steps
const workflow = [
    ["01", "Registration"],
    ["02", "Appointment"],
    ["03", "Consultation"],
    ["04", "Lab / Prescription"],
    ["05", "Admission"],
    ["06", "Billing"],
] as const;

// Data array for feature cards
const features = [
    ["01", "Registration", "A clear first step for every patient and every team."],
    ["02", "Appointments", "Keep schedules visible, balanced and easy to act on."],
    ["03", "Consultation", "Bring the right context into every clinical decision."],
    ["04", "Lab", "Track orders and results without losing the thread of care."],
    ["05", "Admission", "Coordinate beds, transfers and in-patient journeys."],
    ["06", "Billing", "Make charges transparent from service to settlement."],
] as const;

// Data array for role badges
const roles = [
    ["Admin", "bg-ink-200 text-ink-700", "admin"],
    ["Doctor", "bg-primary-soft text-primary-soft-fg", "doctor"],
    ["Nurse", "bg-accent-soft text-accent-soft-fg", "nurse"],
    ["Receptionist", "bg-warning-soft text-warning-soft-fg", "receptionist"],
    ["Lab", "bg-success-soft text-success-soft-fg", "lab"],
    ["Pharmacy", "bg-accent-soft text-accent-soft-fg", "pharmacy"],
    ["Patient", "bg-surface-sunken text-fg-muted", "patient"],
] as const;

// SVG Medical Cross Icon
function Mark() {
    return (
        <span
            className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-fg shadow-xs"
            aria-hidden="true"
        >
            <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                className="size-5"
            >
                <title>HMS medical cross</title>
                <path d="M12 4v16M4 12h16" strokeLinecap="round" />
                <path d="M7 7h10v10H7z" opacity="0.35" />
            </svg>
        </span>
    );
}

// SVG Arrow Icon
function Arrow() {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            className="size-[18px]"
            aria-hidden="true"
        >
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

type RoleIconName = (typeof roles)[number][2];

function RoleIcon({ name }: { name: RoleIconName }) {
    const commonProps = {
        className: "size-5",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.75,
        strokeLinecap: "round" as const,
        strokeLinejoin: "round" as const,
        "aria-hidden": true,
    };

    if (name === "admin") {
        return (
            <svg {...commonProps}>
                <title>Admin settings</title>
                <path d="M12 3 5 6v5c0 4.4 2.9 8.3 7 10 4.1-1.7 7-5.6 7-10V6l-7-3Z" />
                <path d="M12 8v4M10 10h4" />
            </svg>
        );
    }
    if (name === "doctor") {
        return (
            <svg {...commonProps}>
                <title>Doctor medical care</title>
                <path d="M6 4v6a4 4 0 0 0 8 0V4M4 4h4M12 4h4" />
                <path d="M14 14h3a3 3 0 0 1 3 3v3M17 17h2" />
                <circle cx="6" cy="4" r="2" />
                <circle cx="16" cy="4" r="2" />
            </svg>
        );
    }
    if (name === "nurse") {
        return (
            <svg {...commonProps}>
                <title>Nurse healthcare</title>
                <circle cx="12" cy="7" r="3" />
                <path d="M6 20a6 6 0 0 1 12 0M12 5V2M10.5 3.5h3" />
            </svg>
        );
    }
    if (name === "receptionist") {
        return (
            <svg {...commonProps}>
                <title>Receptionist front desk</title>
                <circle cx="12" cy="7" r="3" />
                <path d="M6 20a6 6 0 0 1 12 0M4 12a8 8 0 0 1 16 0M4 12v3a2 2 0 0 0 2 2M20 12v3a2 2 0 0 1-2 2M18 17h2" />
            </svg>
        );
    }
    if (name === "lab") {
        return (
            <svg {...commonProps}>
                <title>Laboratory flask</title>
                <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3" />
                <path d="M7 16h10" />
            </svg>
        );
    }
    if (name === "pharmacy") {
        return (
            <svg {...commonProps}>
                <title>Pharmacy medicine</title>
                <path d="m8 16 8-8M7 7a3 3 0 0 1 4.2-4.2l9 9A3 3 0 0 1 16 16L7 7Z" />
                <path d="M5 19h5M7.5 16.5v5" />
            </svg>
        );
    }
    return (
        <svg {...commonProps}>
            <title>Patient profile</title>
            <circle cx="12" cy="7" r="3" />
            <path d="M5 21a7 7 0 0 1 14 0" />
        </svg>
    );
}

function DashboardPreview() {
    return (
        <section
            className="relative rounded-xl border border-line bg-surface-raised p-3 shadow-lg sm:p-5"
            aria-label="Synthetic HMS dashboard preview"
        >
            <div className="flex items-center justify-between border-b border-line pb-4">
                <div className="flex items-center gap-2">
                    <Mark />
                    <div>
                        <p className="text-sm font-semibold text-fg">Today at HMS</p>
                        <p className="text-xs text-fg-subtle">Thursday, 20 Aug 2026</p>
                    </div>
                </div>
                <span className="hidden rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success-soft-fg sm:inline-flex">
                    System healthy
                </span>
            </div>
            <div className="grid gap-3 py-4 sm:grid-cols-3">
                <div className="rounded-lg bg-primary-soft p-3">
                    <p className="text-xs text-primary-soft-fg">Appointments</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-fg">24</p>
                    <p className="mt-1 text-xs text-fg-muted">6 awaiting check-in</p>
                </div>
                <div className="rounded-lg bg-accent-soft p-3">
                    <p className="text-xs text-accent-soft-fg">In-patients</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-fg">48</p>
                    <p className="mt-1 text-xs text-fg-muted">82% bed capacity</p>
                </div>
                <div className="rounded-lg bg-success-soft p-3">
                    <p className="text-xs text-success-soft-fg">Collected today</p>
                    <p className="mt-1 text-2xl font-semibold tracking-tight text-fg">₹18,420</p>
                    <p className="mt-1 text-xs text-fg-muted">12 invoices settled</p>
                </div>
            </div>
            <div className="rounded-lg border border-line bg-surface p-3">
                <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-fg">Care activity</p>
                    <span className="flex items-center gap-2 text-xs text-fg-subtle">
                        <span className="h-2 w-2 rounded-full bg-success animate-pulse shadow-glow-success" />
                        Live overview
                    </span>
                </div>
                <div className="space-y-3">
                    {[
                        [
                            "Consultation complete",
                            "Dr. Meera Shah · General medicine",
                            "09:42",
                            "bg-success-soft text-success-soft-fg",
                        ],
                        [
                            "Lab result ready",
                            "Order LAB-2048 · Blood panel",
                            "09:28",
                            "bg-accent-soft text-accent-soft-fg",
                        ],
                        [
                            "New appointment",
                            "Patient portal · 14:30",
                            "09:10",
                            "bg-primary-soft text-primary-soft-fg",
                        ],
                    ].map(([title, detail, time, tone]) => (
                        <div className="flex items-center gap-3" key={title}>
                            <span
                                className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${tone}`}
                            >
                                {title.slice(0, 1)}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-fg">{title}</p>
                                <p className="truncate text-xs text-fg-subtle">{detail}</p>
                            </div>
                            <span className="font-mono text-xs text-fg-subtle">{time}</span>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}

export default function Home() {
    return (
        <div className="min-h-screen overflow-hidden bg-canvas text-fg">
            <main id="top">
                {/* HERO SECTION */}
                <section
                    className="relative flex min-h-screen flex-col border-b border-line"
                    aria-labelledby="hero-title"
                >
                    <header className="relative z-20 border-b border-line bg-surface/90 backdrop-blur-sm">
                        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                            <a
                                href="#top"
                                className="flex shrink-0 items-center gap-2.5 text-fg"
                                aria-label="HMS home"
                            >
                                <Mark />
                                <span className="text-base font-semibold tracking-tight">HMS</span>
                            </a>
                            <nav
                                className="hidden items-center gap-1 md:flex"
                                aria-label="Main navigation"
                            >
                                {[
                                    ["Platform", "#platform"],
                                    ["Live stats", "#stats"],
                                    ["Workflow", "#workflow"],
                                    ["For teams", "#teams"],
                                ].map(([label, href]) => (
                                    <a
                                        className="rounded-lg px-3 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                                        href={href}
                                        key={label}
                                    >
                                        {label}
                                    </a>
                                ))}
                                <Link
                                    to="/doctors"
                                    className="rounded-lg px-3 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                                >
                                    Doctors
                                </Link>
                            </nav>
                            <div className="flex items-center gap-2">
                                <ThemeToggle />
                                <Link
                                    to="/login"
                                    className="hidden h-9 items-center justify-center rounded-lg px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg sm:inline-flex"
                                >
                                    Sign in
                                </Link>
                                <Link
                                    to="/register"
                                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active"
                                >
                                    Get started <Arrow />
                                </Link>
                            </div>
                        </div>
                    </header>
                    <div className="absolute inset-0 -z-0 bg-primary-soft opacity-40 [mask-image:linear-gradient(to_bottom,black,transparent_70%)]" />
                    <div className="relative flex min-h-[calc(100vh-4rem)] flex-1 items-center">
                        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1fr_0.95fr] lg:gap-20 lg:px-8">
                            <div className="max-w-xl">
                                <p className="mb-5 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                                    <span className="size-2 rounded-full bg-success" /> A calmer way
                                    to care
                                </p>
                                <h1
                                    id="hero-title"
                                    className="max-w-lg text-4xl font-semibold leading-[1.08] tracking-tight text-fg sm:text-5xl lg:text-6xl"
                                >
                                    Every detail of care,{" "}
                                    <span className="text-primary-soft-fg">connected.</span>
                                </h1>
                                <p className="mt-6 max-w-prose text-base leading-7 text-fg-muted">
                                    HMS brings your hospital’s people, patients and processes into
                                    one clear workspace, so every handoff feels informed and every
                                    day runs with less friction.
                                </p>
                                <div className="mt-8 flex flex-wrap items-center gap-3">
                                    <Link
                                        to="/register"
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-fg shadow-xs transition-colors hover:bg-primary-hover active:bg-primary-active"
                                    >
                                        Start with HMS <Arrow />
                                    </Link>
                                    <a
                                        href="#platform"
                                        className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-line-strong bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                                    >
                                        Explore the platform
                                    </a>
                                </div>
                                <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-xs text-fg-subtle">
                                    <span>Role-based by design</span>
                                    <span>One connected record</span>
                                    <span>Built for clarity</span>
                                </div>
                            </div>
                            <DashboardPreview />
                        </div>
                    </div>
                </section>

                {/* PLATFORM FEATURES SECTION */}
                <section
                    id="platform"
                    className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
                    aria-labelledby="platform-title"
                >
                    <div className="max-w-xl">
                        <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                            The HMS platform
                        </p>
                        <h2
                            id="platform-title"
                            className="mt-3 text-xl font-semibold tracking-tight text-fg sm:text-3xl md:text-4xl lg:whitespace-nowrap"
                        >
                            The operational layer your hospital can rely on.
                        </h2>
                        <p className="mt-4 text-sm leading-6 text-fg-muted">
                            From the first registration to the final bill, HMS keeps the full care
                            journey visible and accountable.
                        </p>
                    </div>
                    <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {features.map(([number, title, description]) => (
                            <article
                                className="group rounded-xl border border-line bg-surface p-5 shadow-xs transition-transform duration-150 ease-standard hover:-translate-y-1 hover:shadow-sm"
                                key={title}
                            >
                                <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-medium text-success-soft-fg">
                                        {number}
                                    </span>
                                    <h3 className="text-sm font-semibold text-fg">{title}</h3>
                                </div>
                                <p className="mt-3 text-sm leading-6 text-fg-muted">
                                    {description}
                                </p>
                                <span className="mt-5 inline-flex text-primary-soft-fg transition-transform group-hover:translate-x-1">
                                    <Arrow />
                                </span>
                            </article>
                        ))}
                    </div>
                </section>

                {/* LIVE STATS SECTION */}
                <section
                    id="stats"
                    className="border-y border-line bg-surface-sunken"
                    aria-labelledby="stats-title"
                >
                    <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
                        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                            <div>
                                <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-soft-fg">
                                    Live stats
                                </p>
                                <h2
                                    id="stats-title"
                                    className="mt-3 text-2xl font-semibold tracking-tight text-fg sm:text-3xl"
                                >
                                    What today looks like at HMS.
                                </h2>
                            </div>
                            <p className="max-w-sm text-sm leading-6 text-fg-muted">
                                A synthetic snapshot — this demo has no live database yet, so these
                                numbers are illustrative, not real-time.
                            </p>
                        </div>

                        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <StatCard
                                label="Doctors on staff"
                                value={String(liveCounters.totalDoctors)}
                                helper="Currently accepting patients"
                                tone="primary"
                            />
                            <StatCard
                                label="Departments"
                                value={String(liveCounters.totalDepartments)}
                                helper="Across the hospital"
                                tone="accent"
                            />
                            <StatCard
                                label="Registered patients"
                                value={liveCounters.totalPatients.toLocaleString("en-IN")}
                                helper="All-time"
                                tone="success"
                            />
                            <StatCard
                                label="Appointments today"
                                value={String(liveCounters.appointmentsToday)}
                                helper={`${todayAppointmentsByStatus.COMPLETED} completed so far`}
                                tone="warning"
                            />
                        </div>

                        <div className="mt-6 grid gap-4 lg:grid-cols-2">
                            <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                                <div className="flex items-center justify-between">
                                    <h3 className="text-sm font-semibold text-fg">
                                        Appointment volume, last 7 days
                                    </h3>
                                </div>
                                <div className="mt-4">
                                    <BarChart
                                        title="Appointment volume, last 7 days"
                                        data={weeklyAppointmentVolume.map((point) => ({
                                            label: point.label,
                                            value: point.count,
                                        }))}
                                        barClassName="fill-primary"
                                    />
                                </div>
                            </div>

                            <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                                <h3 className="text-sm font-semibold text-fg">
                                    Today's appointments by status
                                </h3>
                                <div className="mt-5">
                                    <StatusBreakdown
                                        items={[
                                            {
                                                label: "Booked",
                                                value: todayAppointmentsByStatus.BOOKED,
                                                tone: "primary",
                                            },
                                            {
                                                label: "Checked in",
                                                value: todayAppointmentsByStatus.CHECKED_IN,
                                                tone: "accent",
                                            },
                                            {
                                                label: "In consultation",
                                                value: todayAppointmentsByStatus.IN_CONSULTATION,
                                                tone: "accent",
                                            },
                                            {
                                                label: "Completed",
                                                value: todayAppointmentsByStatus.COMPLETED,
                                                tone: "success",
                                            },
                                            {
                                                label: "Cancelled",
                                                value: todayAppointmentsByStatus.CANCELLED,
                                                tone: "danger",
                                            },
                                            {
                                                label: "No-show",
                                                value: todayAppointmentsByStatus.NO_SHOW,
                                                tone: "neutral",
                                            },
                                        ]}
                                    />
                                </div>
                            </div>

                            <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                                <h3 className="text-sm font-semibold text-fg">
                                    Collections, last 7 days
                                </h3>
                                <div className="mt-4">
                                    <BarChart
                                        title="Collections, last 7 days"
                                        data={weeklyCollectionsMinor.map((point) => ({
                                            label: point.label,
                                            value: point.amountMinor,
                                        }))}
                                        valueFormatter={(value) =>
                                            formatMinorCurrency(value).replace("₹", "").trim()
                                        }
                                        barClassName="fill-success"
                                    />
                                </div>
                            </div>

                            <div className="rounded-xl border border-line bg-surface p-5 shadow-xs">
                                <h3 className="text-sm font-semibold text-fg">Bed occupancy</h3>
                                <div className="mt-5">
                                    <StatusBreakdown
                                        items={wardOccupancy.map((ward) => ({
                                            label: ward.wardName,
                                            value: ward.occupied,
                                            tone:
                                                ward.occupied / ward.total > 0.85
                                                    ? "danger"
                                                    : ward.occupied / ward.total > 0.6
                                                      ? "warning"
                                                      : "success",
                                        }))}
                                    />
                                </div>
                                <p className="mt-4 text-xs text-fg-subtle">
                                    Occupied beds shown against each ward's total capacity.
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* TEAMS SECTION */}
                <section
                    id="teams"
                    className="border-y border-line bg-surface-sunken"
                    aria-labelledby="teams-title"
                >
                    <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-16 sm:px-6 md:py-20 lg:grid-cols-[0.8fr_1.2fr] lg:px-8">
                        <div>
                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent-soft-fg">
                                One system, every role
                            </p>
                            <h2
                                id="teams-title"
                                className="mt-3 text-2xl font-semibold tracking-tight text-fg sm:text-3xl"
                            >
                                Clarity for the people who make care happen.
                            </h2>
                            <p className="mt-4 max-w-prose text-sm leading-6 text-fg-muted">
                                Focused views give each team the context they need, while shared
                                records keep the whole hospital moving together.
                            </p>
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                            {roles.map(([role, tone, icon]) => (
                                <div
                                    className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3"
                                    key={role}
                                >
                                    <span
                                        className={`flex size-9 shrink-0 items-center justify-center rounded-full ${tone}`}
                                    >
                                        <RoleIcon name={icon} />
                                    </span>
                                    <span className="text-sm font-medium text-fg">{role}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* WORKFLOW SECTION */}
                <section
                    id="workflow"
                    className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8"
                    aria-labelledby="workflow-title"
                >
                    <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                        <div>
                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-success-soft-fg">
                                A complete care journey
                            </p>
                            <h2
                                id="workflow-title"
                                className="mt-3 text-2xl font-semibold tracking-tight text-fg sm:text-3xl"
                            >
                                One continuous workflow.
                            </h2>
                        </div>
                        <p className="max-w-sm text-sm leading-6 text-fg-muted">
                            No disconnected tools. No missing context. Just a shared path from
                            arrival to resolution.
                        </p>
                    </div>

                    <div className="mt-10 grid overflow-hidden rounded-md border border-line bg-surface sm:grid-cols-3 lg:grid-cols-6">
                        {workflow.map(([number, label], index) => (
                            <div
                                className="relative flex flex-col justify-between border-b border-line p-4 min-h-[100px] last:border-b-0 sm:border-r sm:last:border-r-0 lg:border-b-0"
                                key={label}
                            >
                                <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-medium text-success-soft-fg">
                                        {number}
                                    </span>
                                    <p className="text-sm font-semibold text-fg">{label}</p>
                                </div>

                                {index < workflow.length - 1 && (
                                    <div className="flex justify-end text-fg-subtle">
                                        <Arrow />
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </section>

                {/* CALL TO ACTION SECTION */}
                <section
                    className="mx-4 mb-16 rounded-xl bg-primary px-5 py-12 text-primary-fg shadow-md sm:mx-6 sm:px-10 md:mb-24 md:py-16 lg:mx-auto lg:max-w-7xl lg:px-16"
                    aria-labelledby="cta-title"
                >
                    <div className="flex flex-col justify-between gap-8 md:flex-row md:items-center">
                        <div className="max-w-xl">
                            <p className="text-xs font-medium uppercase tracking-[0.16em] text-primary-fg/70">
                                Ready when you are
                            </p>
                            <h2
                                id="cta-title"
                                className="mt-3 text-3xl font-semibold tracking-tight"
                            >
                                Make the next shift feel more in control.
                            </h2>
                            <p className="mt-4 text-sm leading-6 text-primary-fg/80">
                                Give your teams one dependable place to see what matters and do what
                                is next.
                            </p>
                        </div>
                        <Link
                            to="/register"
                            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-surface px-5 text-sm font-medium text-fg shadow-xs transition-colors hover:bg-surface-hover"
                        >
                            Get started with HMS <Arrow />
                        </Link>
                    </div>
                </section>
            </main>

            <SiteFooter />
        </div>
    );
}
