import { type UserRole, userRoleSchema } from "@hms/shared";

const { PATIENT, DOCTOR, RECEPTIONIST, ADMIN, SUPER_ADMIN } = userRoleSchema.enum;

export type Resource =
    | "patient_demographic"
    | "medical_record"
    | "prescription"
    | "account"
    | "appointment"
    | "doctor_schedule"
    | "lab_catalogue"
    | "billing"
    | "admission"
    | "ward"
    | "lab_order"
    | "lab_results";

export type Action = "read" | "write";

type PermissionMatrix = Record<Resource, Record<Action, UserRole[]>>;

export const ROLE_PERMISSIONS: PermissionMatrix = {
    patient_demographic: {
        read: [PATIENT, DOCTOR, RECEPTIONIST, ADMIN, SUPER_ADMIN],
        write: [PATIENT, RECEPTIONIST, ADMIN, SUPER_ADMIN],
    },
    medical_record: {
        read: [PATIENT, DOCTOR],
        write: [DOCTOR],
    },
    prescription: {
        read: [PATIENT, DOCTOR],
        write: [DOCTOR],
    },
    account: {
        read: [ADMIN, SUPER_ADMIN],
        write: [ADMIN, SUPER_ADMIN],
    },
    appointment: {
        read: [PATIENT, DOCTOR, RECEPTIONIST, ADMIN, SUPER_ADMIN],
        write: [PATIENT, RECEPTIONIST, ADMIN, SUPER_ADMIN],
    },
    doctor_schedule: {
        read: [DOCTOR],
        write: [DOCTOR],
    },
    lab_catalogue: {
        read: [DOCTOR, ADMIN, SUPER_ADMIN],
        write: [ADMIN, SUPER_ADMIN],
    },
    billing: {
        read: [PATIENT, RECEPTIONIST, ADMIN, SUPER_ADMIN],
        write: [RECEPTIONIST, ADMIN, SUPER_ADMIN],
    },
    admission: {
        read: [DOCTOR, RECEPTIONIST, ADMIN, SUPER_ADMIN],
        write: [DOCTOR, RECEPTIONIST],
    },
    ward: {
        read: [DOCTOR, RECEPTIONIST, ADMIN, SUPER_ADMIN],
        write: [ADMIN, SUPER_ADMIN],
    },
    lab_order: { read: [DOCTOR], write: [DOCTOR] },
    lab_results: {
        read: [PATIENT, DOCTOR, "LAB_TECHNICIAN"],
        write: [ADMIN, SUPER_ADMIN, "LAB_TECHNICIAN"],
    },
};
