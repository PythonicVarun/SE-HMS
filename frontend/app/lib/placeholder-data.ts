// Placeholder data for the public site and doctor directory.
//
// The backend currently answers on two routes only (see README.md, "Phase 2, frontend
// scaffolded"), so nothing here comes from the API yet. Every shape below mirrors a table in
// backend/prisma/schema.prisma (named in each comment) so swapping this module for real fetch
// calls later is a like-for-like replacement, not a redesign. All names, numbers and bios are
// synthetic per AGENTS.md rule 7 - no real hospital, doctor or patient is represented.

export type Department = {
    id: number;
    name: string;
    description: string;
};

export type Specialisation = {
    id: number;
    name: string;
    departmentId: number;
};

export type DoctorStatus = "ACTIVE" | "ON_LEAVE" | "INACTIVE" | "RETIRED";

export type Doctor = {
    id: number;
    name: string;
    specialisationId: number;
    qualification: string;
    registrationNo: string;
    yearsExperience: number;
    consultationFeeMinor: number;
    bio: string;
    status: DoctorStatus;
};

/** `doctor_availability`. `dayOfWeek` is 1 (Monday) through 7 (Sunday), per schema.sql. */
export type DoctorAvailability = {
    doctorId: number;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    slotDurationMin: number;
};

/** `doctor_leave`, ISO dates. Only doctors with `status: "ON_LEAVE"` have an active entry. */
export type DoctorLeave = {
    doctorId: number;
    startDate: string;
    endDate: string;
    reason: string;
};

export const departments: Department[] = [
    {
        id: 1,
        name: "General Medicine",
        description: "First point of contact for adult illness, screening and referrals.",
    },
    {
        id: 2,
        name: "Cardiology",
        description: "Heart rhythm, blood pressure and long-term cardiac care.",
    },
    {
        id: 3,
        name: "Orthopaedics",
        description: "Bones, joints, sports injury and post-operative rehabilitation.",
    },
    {
        id: 4,
        name: "Paediatrics",
        description: "Care for infants, children and adolescents up to age 18.",
    },
    {
        id: 5,
        name: "Dermatology",
        description: "Skin, hair and nail conditions, medical and minor procedural.",
    },
    {
        id: 6,
        name: "Gynaecology & Obstetrics",
        description: "Women's health, antenatal care and delivery planning.",
    },
];

export const specialisations: Specialisation[] = [
    { id: 1, name: "Internal Medicine", departmentId: 1 },
    { id: 2, name: "Diabetology", departmentId: 1 },
    { id: 3, name: "Interventional Cardiology", departmentId: 2 },
    { id: 4, name: "Cardiac Electrophysiology", departmentId: 2 },
    { id: 5, name: "Joint Replacement", departmentId: 3 },
    { id: 6, name: "Sports Medicine", departmentId: 3 },
    { id: 7, name: "Neonatology", departmentId: 4 },
    { id: 8, name: "General Paediatrics", departmentId: 4 },
    { id: 9, name: "Cosmetic Dermatology", departmentId: 5 },
    { id: 10, name: "Obstetrics", departmentId: 6 },
    { id: 11, name: "Reproductive Medicine", departmentId: 6 },
];

export const doctors: Doctor[] = [
    {
        id: 1,
        name: "Dr. Meera Shah",
        specialisationId: 1,
        qualification: "MBBS, MD (Internal Medicine)",
        registrationNo: "MCI-118204",
        yearsExperience: 14,
        consultationFeeMinor: 80000,
        bio: "Sees adult patients across chronic and acute general medicine, with a focus on preventive screening.",
        status: "ACTIVE",
    },
    {
        id: 2,
        name: "Dr. Arjun Nair",
        specialisationId: 2,
        qualification: "MBBS, DM (Endocrinology)",
        registrationNo: "MCI-104477",
        yearsExperience: 11,
        consultationFeeMinor: 90000,
        bio: "Manages type 1 and type 2 diabetes, thyroid disorders and long-term metabolic care.",
        status: "ACTIVE",
    },
    {
        id: 3,
        name: "Dr. Kavita Rao",
        specialisationId: 3,
        qualification: "MBBS, DM (Cardiology)",
        registrationNo: "MCI-097315",
        yearsExperience: 19,
        consultationFeeMinor: 150000,
        bio: "Performs angioplasty and manages coronary artery disease from diagnosis through recovery.",
        status: "ACTIVE",
    },
    {
        id: 4,
        name: "Dr. Sameer Khan",
        specialisationId: 4,
        qualification: "MBBS, DM (Cardiology), Fellowship in Electrophysiology",
        registrationNo: "MCI-112690",
        yearsExperience: 9,
        consultationFeeMinor: 140000,
        bio: "Treats arrhythmia and manages pacemaker and defibrillator implants.",
        status: "ON_LEAVE",
    },
    {
        id: 5,
        name: "Dr. Priya Menon",
        specialisationId: 5,
        qualification: "MBBS, MS (Orthopaedics)",
        registrationNo: "MCI-103582",
        yearsExperience: 16,
        consultationFeeMinor: 110000,
        bio: "Specialises in knee and hip replacement, with a dedicated post-operative rehab plan.",
        status: "ACTIVE",
    },
    {
        id: 6,
        name: "Dr. Rohan Verma",
        specialisationId: 6,
        qualification: "MBBS, MS (Orthopaedics), Fellowship in Sports Medicine",
        registrationNo: "MCI-121843",
        yearsExperience: 7,
        consultationFeeMinor: 95000,
        bio: "Works with athletes and active adults on ligament injury, fracture recovery and return to play.",
        status: "ACTIVE",
    },
    {
        id: 7,
        name: "Dr. Ananya Iyer",
        specialisationId: 7,
        qualification: "MBBS, MD (Paediatrics), Fellowship in Neonatology",
        registrationNo: "MCI-108821",
        yearsExperience: 12,
        consultationFeeMinor: 85000,
        bio: "Cares for premature and newborn infants in the first weeks of life.",
        status: "ACTIVE",
    },
    {
        id: 8,
        name: "Dr. Farhan Sheikh",
        specialisationId: 8,
        qualification: "MBBS, MD (Paediatrics)",
        registrationNo: "MCI-115509",
        yearsExperience: 8,
        consultationFeeMinor: 70000,
        bio: "General paediatric care, vaccination schedules and growth monitoring for children.",
        status: "ACTIVE",
    },
    {
        id: 9,
        name: "Dr. Neha Kulkarni",
        specialisationId: 8,
        qualification: "MBBS, DCH",
        registrationNo: "MCI-124117",
        yearsExperience: 5,
        consultationFeeMinor: 65000,
        bio: "Sees infants through teenagers for everyday illness, fevers and check-ups.",
        status: "ACTIVE",
    },
    {
        id: 10,
        name: "Dr. Ishaan Bhatt",
        specialisationId: 9,
        qualification: "MBBS, MD (Dermatology)",
        registrationNo: "MCI-119964",
        yearsExperience: 10,
        consultationFeeMinor: 90000,
        bio: "Treats acne, pigmentation and hair loss, and performs minor dermatological procedures.",
        status: "ACTIVE",
    },
    {
        id: 11,
        name: "Dr. Radhika Pillai",
        specialisationId: 10,
        qualification: "MBBS, MS (Obstetrics & Gynaecology)",
        registrationNo: "MCI-101276",
        yearsExperience: 17,
        consultationFeeMinor: 100000,
        bio: "Guides antenatal care from the first trimester through delivery planning.",
        status: "ACTIVE",
    },
    {
        id: 12,
        name: "Dr. Vikram Desai",
        specialisationId: 11,
        qualification: "MBBS, DGO, Fellowship in Reproductive Medicine",
        registrationNo: "MCI-127350",
        yearsExperience: 13,
        consultationFeeMinor: 120000,
        bio: "Supports fertility evaluation and treatment planning for couples.",
        status: "INACTIVE",
    },
];

export const doctorAvailability: DoctorAvailability[] = [
    { doctorId: 1, dayOfWeek: 1, startTime: "09:00", endTime: "13:00", slotDurationMin: 15 },
    { doctorId: 1, dayOfWeek: 3, startTime: "09:00", endTime: "13:00", slotDurationMin: 15 },
    { doctorId: 1, dayOfWeek: 5, startTime: "14:00", endTime: "17:00", slotDurationMin: 15 },
    { doctorId: 2, dayOfWeek: 2, startTime: "10:00", endTime: "14:00", slotDurationMin: 20 },
    { doctorId: 2, dayOfWeek: 4, startTime: "10:00", endTime: "14:00", slotDurationMin: 20 },
    { doctorId: 3, dayOfWeek: 1, startTime: "11:00", endTime: "15:00", slotDurationMin: 20 },
    { doctorId: 3, dayOfWeek: 4, startTime: "11:00", endTime: "15:00", slotDurationMin: 20 },
    { doctorId: 4, dayOfWeek: 2, startTime: "09:30", endTime: "12:30", slotDurationMin: 30 },
    { doctorId: 5, dayOfWeek: 1, startTime: "10:00", endTime: "16:00", slotDurationMin: 20 },
    { doctorId: 5, dayOfWeek: 6, startTime: "09:00", endTime: "12:00", slotDurationMin: 20 },
    { doctorId: 6, dayOfWeek: 3, startTime: "14:00", endTime: "18:00", slotDurationMin: 20 },
    { doctorId: 6, dayOfWeek: 5, startTime: "14:00", endTime: "18:00", slotDurationMin: 20 },
    { doctorId: 7, dayOfWeek: 2, startTime: "09:00", endTime: "12:00", slotDurationMin: 15 },
    { doctorId: 7, dayOfWeek: 4, startTime: "09:00", endTime: "12:00", slotDurationMin: 15 },
    { doctorId: 8, dayOfWeek: 1, startTime: "16:00", endTime: "19:00", slotDurationMin: 15 },
    { doctorId: 8, dayOfWeek: 3, startTime: "16:00", endTime: "19:00", slotDurationMin: 15 },
    { doctorId: 8, dayOfWeek: 6, startTime: "10:00", endTime: "13:00", slotDurationMin: 15 },
    { doctorId: 9, dayOfWeek: 2, startTime: "16:00", endTime: "19:00", slotDurationMin: 15 },
    { doctorId: 9, dayOfWeek: 5, startTime: "16:00", endTime: "19:00", slotDurationMin: 15 },
    { doctorId: 10, dayOfWeek: 1, startTime: "12:00", endTime: "16:00", slotDurationMin: 20 },
    { doctorId: 10, dayOfWeek: 5, startTime: "12:00", endTime: "16:00", slotDurationMin: 20 },
    { doctorId: 11, dayOfWeek: 2, startTime: "09:00", endTime: "13:00", slotDurationMin: 20 },
    { doctorId: 11, dayOfWeek: 4, startTime: "09:00", endTime: "13:00", slotDurationMin: 20 },
    { doctorId: 11, dayOfWeek: 6, startTime: "09:00", endTime: "12:00", slotDurationMin: 20 },
];

export const doctorLeave: DoctorLeave[] = [
    {
        doctorId: 4,
        startDate: "2026-09-01",
        endDate: "2026-09-10",
        reason: "Conference travel",
    },
];

export function departmentById(id: number): Department | undefined {
    return departments.find((department) => department.id === id);
}

export function specialisationById(id: number): Specialisation | undefined {
    return specialisations.find((specialisation) => specialisation.id === id);
}

export function departmentForDoctor(doctor: Doctor): Department | undefined {
    const specialisation = specialisationById(doctor.specialisationId);
    return specialisation ? departmentById(specialisation.departmentId) : undefined;
}

export function availabilityForDoctor(doctorId: number): DoctorAvailability[] {
    return doctorAvailability
        .filter((slot) => slot.doctorId === doctorId)
        .sort((a, b) => a.dayOfWeek - b.dayOfWeek);
}

export function activeLeaveForDoctor(doctorId: number): DoctorLeave | undefined {
    return doctorLeave.find((leave) => leave.doctorId === doctorId);
}

// ------------------------------------------------------------------------------------------
// Live stats - home page
//
// Synthetic counters shaped after the tables that would back them once the API exists:
// `appointments` (status + a 7-day volume trend), `beds`/`wards` (occupancy), `payments`
// (a 7-day collections trend), and simple row counts on `patients` and `doctors`.
// ------------------------------------------------------------------------------------------

export type AppointmentStatus =
    | "BOOKED"
    | "CHECKED_IN"
    | "IN_CONSULTATION"
    | "COMPLETED"
    | "CANCELLED"
    | "NO_SHOW";

export const todayAppointmentsByStatus: Record<AppointmentStatus, number> = {
    BOOKED: 18,
    CHECKED_IN: 6,
    IN_CONSULTATION: 4,
    COMPLETED: 21,
    CANCELLED: 3,
    NO_SHOW: 2,
};

/** Last 7 days of `appointments` volume, oldest first. */
export const weeklyAppointmentVolume: { label: string; count: number }[] = [
    { label: "Fri", count: 42 },
    { label: "Sat", count: 37 },
    { label: "Sun", count: 19 },
    { label: "Mon", count: 51 },
    { label: "Tue", count: 46 },
    { label: "Wed", count: 49 },
    { label: "Thu", count: 54 },
];

export type WardOccupancy = {
    wardName: string;
    total: number;
    occupied: number;
};

/** `wards` joined against `beds`, grouped by `beds.status`. */
export const wardOccupancy: WardOccupancy[] = [
    { wardName: "General Ward", total: 40, occupied: 33 },
    { wardName: "ICU", total: 12, occupied: 10 },
    { wardName: "Paediatric Ward", total: 18, occupied: 9 },
    { wardName: "Maternity Ward", total: 16, occupied: 11 },
];

/** Last 7 days of `payments.amount_minor`, summed by day, oldest first. */
export const weeklyCollectionsMinor: { label: string; amountMinor: number }[] = [
    { label: "Fri", amountMinor: 186400 },
    { label: "Sat", amountMinor: 152200 },
    { label: "Sun", amountMinor: 74800 },
    { label: "Mon", amountMinor: 231600 },
    { label: "Tue", amountMinor: 198900 },
    { label: "Wed", amountMinor: 212300 },
    { label: "Thu", amountMinor: 244700 },
];

export const liveCounters = {
    totalDoctors: doctors.filter((doctor) => doctor.status === "ACTIVE").length,
    totalDepartments: departments.length,
    totalPatients: 6842,
    appointmentsToday: Object.values(todayAppointmentsByStatus).reduce(
        (sum, value) => sum + value,
        0,
    ),
};
