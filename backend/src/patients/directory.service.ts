import type { PatientListQuery, PatientProfileResponse, UserRole } from "@hms/shared";
import { recordAuditLog } from "../audit/service.js";
import type { AuthenticatedPrincipal } from "../auth/middleware.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

export interface PatientRecordPolicy {
    scope: "self" | "assigned" | "all";
    clinical: boolean;
    billing: boolean;
}

export const patientRecordPolicyForRole = (role: UserRole): PatientRecordPolicy | null => {
    switch (role) {
        case "PATIENT":
            return { scope: "self", clinical: true, billing: true };
        case "DOCTOR":
            return { scope: "assigned", clinical: true, billing: false };
        case "RECEPTIONIST":
        case "ADMIN":
        case "SUPER_ADMIN":
            return { scope: "all", clinical: false, billing: true };
        default:
            return null;
    }
};

interface PatientAccess {
    where: Prisma.patientsWhereInput;
    doctorId?: number;
    clinical: boolean;
    billing: boolean;
}

const resolvePatientAccess = async (
    prisma: PrismaClient,
    principal: AuthenticatedPrincipal,
): Promise<PatientAccess> => {
    const policy = patientRecordPolicyForRole(principal.role);

    if (policy === null) {
        throw new HttpError(403, "FORBIDDEN", "You cannot access patient records");
    }

    if (policy.scope === "self") {
        return {
            where: { user_id: principal.userId, deleted_at: null },
            clinical: policy.clinical,
            billing: policy.billing,
        };
    }

    if (policy.scope === "assigned") {
        const doctor = await prisma.doctors.findUnique({
            where: { user_id: principal.userId },
            select: { id: true },
        });

        if (doctor === null) {
            throw new HttpError(403, "FORBIDDEN", "Your account is not linked to a doctor profile");
        }

        return {
            where: {
                appointments: { some: { doctor_id: doctor.id } },
                deleted_at: null,
            },
            doctorId: doctor.id,
            clinical: policy.clinical,
            billing: policy.billing,
        };
    }

    return {
        where: { deleted_at: null },
        clinical: policy.clinical,
        billing: policy.billing,
    };
};

export const listPatients = async (
    prisma: PrismaClient,
    principal: AuthenticatedPrincipal,
    query: PatientListQuery,
) => {
    const access = await resolvePatientAccess(prisma, principal);
    const search = query.q?.trim();
    const filters: Prisma.patientsWhereInput[] = [access.where];

    if (query.gender !== undefined) {
        filters.push({ gender: query.gender });
    }

    if (search !== undefined && search.length > 0) {
        filters.push({
            OR: [
                { mrn: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
                { phone: { contains: search, mode: "insensitive" } },
            ],
        });
    }

    const where: Prisma.patientsWhereInput = {
        AND: filters,
    };
    const orderBy: Prisma.patientsOrderByWithRelationInput =
        query.sort === "mrn"
            ? { mrn: query.order }
            : query.sort === "created_at"
              ? { created_at: query.order }
              : { name: query.order };
    const skip = (query.page - 1) * query.pageSize;

    const [records, total] = await Promise.all([
        prisma.patients.findMany({
            where,
            orderBy,
            skip,
            take: query.pageSize,
            select: {
                id: true,
                mrn: true,
                name: true,
                date_of_birth: true,
                gender: true,
                phone: true,
            },
        }),
        prisma.patients.count({ where }),
    ]);

    return {
        patients: records.map((patient) => ({
            ...patient,
            date_of_birth: patient.date_of_birth.toISOString().slice(0, 10),
        })),
        page: query.page,
        pageSize: query.pageSize,
        total,
    };
};

export const getPatientProfile = async (
    prisma: PrismaClient,
    principal: AuthenticatedPrincipal,
    identifier: string,
    ipAddress?: string,
): Promise<PatientProfileResponse> => {
    const access = await resolvePatientAccess(prisma, principal);
    const numericId = /^\d+$/.test(identifier) ? Number(identifier) : null;
    const identityWhere: Prisma.patientsWhereInput =
        numericId !== null && Number.isSafeInteger(numericId)
            ? { id: numericId }
            : { mrn: identifier };
    const where: Prisma.patientsWhereInput = {
        AND: [access.where, identityWhere],
    };
    const basePatientSelect = {
        id: true,
        mrn: true,
        name: true,
        date_of_birth: true,
        gender: true,
        phone: true,
        address: true,
        emergency_contact: true,
    } as const;
    const patient = await prisma.patients.findFirst({ where, select: basePatientSelect });

    if (patient === null) {
        throw new HttpError(404, "PATIENT_NOT_FOUND", "Patient record was not found");
    }

    const clinicalDetails = access.clinical
        ? await prisma.patients.findUnique({
              where: { id: patient.id },
              select: { blood_group: true, allergies: true, chronic_conditions: true },
          })
        : null;

    const appointmentScope: Prisma.appointmentsWhereInput = {
        patient_id: patient.id,
        ...(access.doctorId === undefined ? {} : { doctor_id: access.doctorId }),
    };

    const [appointments, consultations, labOrders, invoices] = await Promise.all([
        prisma.appointments.findMany({
            where: appointmentScope,
            orderBy: { starts_at: "desc" },
            select: {
                id: true,
                starts_at: true,
                ends_at: true,
                status: true,
                doctor_id: true,
                doctors: { select: { users: { select: { name: true } } } },
            },
        }),
        access.clinical
            ? prisma.consultations.findMany({
                  where: {
                      deleted_at: null,
                      appointments: appointmentScope,
                  },
                  orderBy: { created_at: "desc" },
                  select: {
                      id: true,
                      chief_complaint: true,
                      findings: true,
                      diagnosis: true,
                      advice: true,
                      follow_up_date: true,
                      completed_at: true,
                      prescriptions: {
                          select: {
                              id: true,
                              deleted_at: true,
                              issued_at: true,
                              prescription_items: {
                                  select: {
                                      id: true,
                                      drug_name: true,
                                      strength: true,
                                      dose: true,
                                      frequency: true,
                                      duration_days: true,
                                      instructions: true,
                                  },
                              },
                          },
                      },
                  },
              })
            : Promise.resolve([]),
        access.clinical
            ? prisma.lab_orders.findMany({
                  where: {
                      patient_id: patient.id,
                      consultations: { appointments: appointmentScope },
                  },
                  orderBy: { ordered_at: "desc" },
                  select: {
                      id: true,
                      status: true,
                      ordered_at: true,
                      lab_order_items: {
                          select: {
                              value: true,
                              unit: true,
                              reference_range: true,
                              abnormal_flag: true,
                              report_file_url: true,
                              lab_tests: { select: { name: true } },
                          },
                      },
                  },
              })
            : Promise.resolve([]),
        access.billing
            ? prisma.invoices.findMany({
                  where: { patient_id: patient.id },
                  orderBy: { created_at: "desc" },
                  select: {
                      id: true,
                      number: true,
                      status: true,
                      total_minor: true,
                      issued_at: true,
                      invoice_line_items: {
                          orderBy: { id: "asc" },
                          select: {
                              id: true,
                              description: true,
                              quantity: true,
                              unit_price_minor: true,
                              amount_minor: true,
                          },
                      },
                      payments: {
                          select: {
                              amount_minor: true,
                              method: true,
                              received_at: true,
                          },
                      },
                  },
              })
            : Promise.resolve([]),
    ]);

    if (access.clinical) {
        await recordAuditLog(prisma, {
            actorUserId: principal.userId,
            action: "MEDICAL_RECORD_READ",
            entityType: "patients",
            entityId: patient.id,
            ipAddress,
        });
        for (const consultation of consultations) {
            await recordAuditLog(prisma, {
                actorUserId: principal.userId,
                action: "MEDICAL_RECORD_READ",
                entityType: "consultations",
                entityId: consultation.id,
                ipAddress,
            });
        }
        for (const order of labOrders) {
            await recordAuditLog(prisma, {
                actorUserId: principal.userId,
                action: "MEDICAL_RECORD_READ",
                entityType: "lab_orders",
                entityId: order.id,
                ipAddress,
            });
        }
    }

    return {
        patient: {
            id: patient.id,
            mrn: patient.mrn,
            name: patient.name,
            date_of_birth: patient.date_of_birth.toISOString().slice(0, 10),
            gender: patient.gender,
            phone: patient.phone,
            address: patient.address,
            emergency_contact: patient.emergency_contact,
            ...(clinicalDetails === null ? {} : clinicalDetails),
        },
        permissions: { clinical: access.clinical, billing: access.billing },
        appointments: appointments.map((appointment) => ({
            id: appointment.id,
            starts_at: appointment.starts_at.toISOString(),
            ends_at: appointment.ends_at.toISOString(),
            status: appointment.status,
            doctor_id: appointment.doctor_id,
            doctor_name: appointment.doctors.users.name,
        })),
        consultations: consultations.map((consultation) => ({
            id: consultation.id,
            chief_complaint: consultation.chief_complaint,
            findings: consultation.findings,
            diagnosis: consultation.diagnosis,
            advice: consultation.advice,
            follow_up_date: consultation.follow_up_date?.toISOString().slice(0, 10) ?? null,
            completed_at: consultation.completed_at?.toISOString() ?? null,
            prescription_id:
                consultation.prescriptions !== null &&
                consultation.prescriptions.deleted_at === null
                    ? consultation.prescriptions.id
                    : null,
            prescription:
                consultation.prescriptions !== null &&
                consultation.prescriptions.deleted_at === null
                    ? {
                          issued_at: consultation.prescriptions.issued_at.toISOString(),
                          items: consultation.prescriptions.prescription_items,
                      }
                    : null,
        })),
        lab_reports: labOrders.map((order) => ({
            id: order.id,
            status: order.status,
            ordered_at: order.ordered_at.toISOString(),
            items: order.lab_order_items.map((item) => ({
                test_name: item.lab_tests.name,
                value: order.status === "VERIFIED" ? item.value : null,
                unit: order.status === "VERIFIED" ? item.unit : null,
                reference_range: item.reference_range,
                abnormal_flag: order.status === "VERIFIED" ? item.abnormal_flag : false,
                report_file_url: order.status === "VERIFIED" ? item.report_file_url : null,
            })),
        })),
        invoices: invoices.map((invoice) => ({
            id: invoice.id,
            number: invoice.number,
            status: invoice.status,
            total_minor: invoice.total_minor.toString(),
            issued_at: invoice.issued_at?.toISOString() ?? null,
            items: invoice.invoice_line_items.map((item) => ({
                id: item.id,
                description: item.description,
                quantity: item.quantity,
                unit_price_minor: item.unit_price_minor.toString(),
                amount_minor: item.amount_minor.toString(),
            })),
            payments: invoice.payments.map((payment) => ({
                amount_minor: payment.amount_minor.toString(),
                method: payment.method,
                received_at: payment.received_at.toISOString(),
            })),
        })),
    };
};
