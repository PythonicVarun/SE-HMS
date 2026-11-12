import {
    adminDoctorListQuerySchema,
    adminDoctorListResponseSchema,
    adminUserListResponseSchema,
    auditLogListQuerySchema,
    auditLogListResponseSchema,
    createDoctorRequestSchema,
    createDoctorResponseSchema,
    createStaffRequestSchema,
    createStaffResponseSchema,
    updateAccountStatusSchema,
    updateUserRoleResponseSchema,
    updateUserRoleSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import { recordAuditLog } from "../audit/service.js";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import { hashPassword } from "../auth/password.js";
import { invalidateCachedUser } from "../auth/user-cache.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

const ASSIGNABLE_ROLES = new Set(["PATIENT", "DOCTOR", "RECEPTIONIST", "ADMIN", "LAB_TECHNICIAN"]);

export const createAdminRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();

    router.use(requireAuthentication(prisma, authConfig));

    router.get(
        "/doctors",
        requirePermission("account", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = adminDoctorListQuerySchema.safeParse(req.query);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the doctor list filters");
            }

            const { q, specialisation_id, status, page, pageSize } = parsed.data;
            const where: Prisma.doctorsWhereInput = {
                ...(specialisation_id === undefined ? {} : { specialisation_id }),
                ...(status === undefined ? {} : { status }),
                ...(q === undefined || q.length === 0
                    ? {}
                    : {
                          OR: [
                              { registration_no: { contains: q, mode: "insensitive" } },
                              { qualification: { contains: q, mode: "insensitive" } },
                              { users: { is: { name: { contains: q, mode: "insensitive" } } } },
                              {
                                  specialisations: {
                                      is: { name: { contains: q, mode: "insensitive" } },
                                  },
                              },
                          ],
                      }),
            };

            const [records, total, specialisations] = await Promise.all([
                prisma.doctors.findMany({
                    where,
                    orderBy: [{ users: { name: "asc" } }, { id: "asc" }],
                    skip: (page - 1) * pageSize,
                    take: pageSize,
                    select: {
                        id: true,
                        qualification: true,
                        registration_no: true,
                        years_experience: true,
                        consultation_fee_minor: true,
                        status: true,
                        users: { select: { name: true } },
                        specialisations: {
                            select: {
                                id: true,
                                name: true,
                                departments: { select: { name: true } },
                            },
                        },
                    },
                }),
                prisma.doctors.count({ where }),
                prisma.specialisations.findMany({
                    orderBy: { name: "asc" },
                    select: { id: true, name: true },
                }),
            ]);

            res.json(
                adminDoctorListResponseSchema.parse({
                    doctors: records.map((doctor) => ({
                        id: doctor.id,
                        name: doctor.users.name,
                        specialisation_id: doctor.specialisations.id,
                        specialisation: doctor.specialisations.name,
                        department: doctor.specialisations.departments.name,
                        qualification: doctor.qualification,
                        registration_no: doctor.registration_no,
                        years_experience: doctor.years_experience,
                        consultation_fee_minor: doctor.consultation_fee_minor.toString(),
                        status: doctor.status,
                    })),
                    specialisations,
                    page,
                    pageSize,
                    total,
                }),
            );
        },
    );

    router.get(
        "/users",
        requirePermission("account", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            const users = await prisma.users.findMany({
                orderBy: [{ name: "asc" }, { id: "asc" }],
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    status: true,
                    created_at: true,
                    patients: { select: { id: true } },
                    doctors: { select: { id: true } },
                    admins: { select: { id: true } },
                },
            });

            res.json(
                adminUserListResponseSchema.parse({
                    users: users.map((user) => ({
                        id: user.id,
                        name: user.name,
                        email: user.email,
                        role: user.role,
                        status: user.status,
                        created_at: user.created_at.toISOString(),
                        patient_id: user.patients?.id ?? null,
                        has_patient_profile: user.patients !== null,
                        has_doctor_profile: user.doctors !== null,
                        has_admin_profile: user.admins !== null,
                    })),
                }),
            );
        },
    );

    router.patch(
        "/users/:id/role",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = updateUserRoleSchema.safeParse(req.body);
            const id = Number(req.params.id);
            const actor = res.locals.authenticatedUser;

            if (!parsed.success || !Number.isInteger(id) || id <= 0) {
                throw new HttpError(400, "VALIDATION_FAILED", "Invalid role update request");
            }
            if (!ASSIGNABLE_ROLES.has(parsed.data.role)) {
                throw new HttpError(400, "INVALID_ROLE", "This role cannot be assigned here");
            }

            const updated = await prisma.$transaction(async (tx) => {
                const user = await tx.users.findUnique({
                    where: { id },
                    select: {
                        id: true,
                        role: true,
                        patients: { select: { id: true } },
                        doctors: { select: { id: true } },
                        admins: { select: { id: true } },
                    },
                });

                if (user === null) {
                    throw new HttpError(404, "NOT_FOUND", "Account not found");
                }
                if (user.id === actor.userId) {
                    throw new HttpError(400, "INVALID_ROLE", "You cannot change your own role");
                }
                if (user.role === parsed.data.role) {
                    return user;
                }
                if (parsed.data.role === "PATIENT" && user.patients === null) {
                    throw new HttpError(
                        409,
                        "PATIENT_PROFILE_REQUIRED",
                        "A patient profile is required before assigning the Patient role",
                    );
                }
                if (parsed.data.role === "DOCTOR" && user.doctors === null) {
                    if (parsed.data.doctor_profile === undefined) {
                        throw new HttpError(
                            409,
                            "DOCTOR_PROFILE_REQUIRED",
                            "Provide doctor profile details before assigning the Doctor role",
                        );
                    }
                    const doctorProfile = parsed.data.doctor_profile;
                    const [specialisation, existingDoctor] = await Promise.all([
                        tx.specialisations.findUnique({
                            where: { id: doctorProfile.specialisation_id },
                        }),
                        tx.doctors.findUnique({
                            where: { registration_no: doctorProfile.registration_no },
                        }),
                    ]);
                    if (specialisation === null) {
                        throw new HttpError(404, "NOT_FOUND", "Specialisation not found");
                    }
                    if (existingDoctor !== null) {
                        throw new HttpError(
                            409,
                            "REGISTRATION_NUMBER_TAKEN",
                            "Registration number is already in use",
                        );
                    }
                    await tx.doctors.create({
                        data: {
                            user_id: id,
                            specialisation_id: doctorProfile.specialisation_id,
                            qualification: doctorProfile.qualification,
                            registration_no: doctorProfile.registration_no,
                            years_experience: doctorProfile.years_experience,
                            consultation_fee_minor: BigInt(doctorProfile.consultation_fee_minor),
                            bio: doctorProfile.bio,
                        },
                    });
                } else if (
                    parsed.data.doctor_profile !== undefined &&
                    parsed.data.role !== "DOCTOR"
                ) {
                    throw new HttpError(
                        400,
                        "INVALID_ROLE_PROFILE",
                        "Doctor profile details are only valid for the Doctor role",
                    );
                }

                const next = await tx.users.update({
                    where: { id },
                    data: { role: parsed.data.role },
                    select: { id: true, role: true },
                });

                if (parsed.data.role === "ADMIN" && user.admins === null) {
                    await tx.admins.create({
                        data: {
                            user_id: id,
                            employee_id: `ADM-${id}`,
                            designation: "Administrator",
                        },
                    });
                }

                await recordAuditLog(tx, {
                    actorUserId: actor.userId,
                    action: "ROLE_CHANGED",
                    entityType: "USER",
                    entityId: id,
                    ipAddress: req.ip,
                    beforeJson: { id: user.id, role: user.role },
                    afterJson: { id: next.id, role: next.role },
                });
                return next;
            });

            await invalidateCachedUser(id);
            res.json(updateUserRoleResponseSchema.parse(updated));
        },
    );

    router.get(
        "/audit-logs",
        requirePermission("account", "read"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = auditLogListQuerySchema.safeParse(req.query);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the audit log filters");
            }

            const { actor, entity_type, start_date, end_date, page, pageSize } = parsed.data;
            const start =
                start_date === undefined ? undefined : new Date(`${start_date}T00:00:00.000Z`);
            const end = end_date === undefined ? undefined : new Date(`${end_date}T00:00:00.000Z`);
            if (end !== undefined) {
                end.setUTCDate(end.getUTCDate() + 1);
            }

            const where: Prisma.audit_logsWhereInput = {
                ...(entity_type === undefined || entity_type.length === 0 ? {} : { entity_type }),
                ...(actor === undefined || actor.length === 0
                    ? {}
                    : {
                          users: {
                              is: {
                                  OR: [
                                      { name: { contains: actor, mode: "insensitive" } },
                                      { email: { contains: actor, mode: "insensitive" } },
                                  ],
                              },
                          },
                      }),
                ...(start === undefined && end === undefined
                    ? {}
                    : {
                          created_at: {
                              ...(start === undefined ? {} : { gte: start }),
                              ...(end === undefined ? {} : { lt: end }),
                          },
                      }),
            };

            const [records, total] = await Promise.all([
                prisma.audit_logs.findMany({
                    where,
                    orderBy: [{ created_at: "desc" }, { id: "desc" }],
                    skip: (page - 1) * pageSize,
                    take: pageSize,
                    select: {
                        id: true,
                        created_at: true,
                        action: true,
                        entity_type: true,
                        entity_id: true,
                        users: { select: { id: true, name: true, role: true } },
                    },
                }),
                prisma.audit_logs.count({ where }),
            ]);

            res.json(
                auditLogListResponseSchema.parse({
                    audit_logs: records.map((record) => ({
                        id: record.id,
                        created_at: record.created_at.toISOString(),
                        action: record.action,
                        entity_type: record.entity_type,
                        entity_id: record.entity_id,
                        actor: record.users,
                    })),
                    page,
                    pageSize,
                    total,
                }),
            );
        },
    );

    router.post(
        "/doctors",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = createDoctorRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(
                    400,
                    "VALIDATION_FAILED",
                    "Check the doctor details you entered",
                );
            }

            const { user_id, specialisation_id, registration_no } = parsed.data;
            const [user, specialisation, existingDoctor] = await Promise.all([
                prisma.users.findUnique({
                    where: { id: user_id },
                    select: { role: true, doctors: { select: { id: true } } },
                }),
                prisma.specialisations.findUnique({ where: { id: specialisation_id } }),
                prisma.doctors.findUnique({ where: { registration_no } }),
            ]);

            if (user === null) {
                throw new HttpError(404, "NOT_FOUND", "Doctor account not found");
            }

            if (user.role !== "DOCTOR") {
                throw new HttpError(409, "INVALID_DOCTOR_ACCOUNT", "Choose a doctor account");
            }

            if (user.doctors !== null) {
                throw new HttpError(
                    409,
                    "DOCTOR_PROFILE_EXISTS",
                    "This account already has a doctor profile",
                );
            }

            if (specialisation === null) {
                throw new HttpError(404, "NOT_FOUND", "Specialisation not found");
            }

            if (existingDoctor !== null) {
                throw new HttpError(
                    409,
                    "REGISTRATION_NUMBER_TAKEN",
                    "Registration number is already in use",
                );
            }

            const doctor = await prisma.doctors.create({
                data: {
                    user_id,
                    specialisation_id,
                    qualification: parsed.data.qualification,
                    registration_no,
                    years_experience: parsed.data.years_experience,
                    consultation_fee_minor: BigInt(parsed.data.consultation_fee_minor),
                    bio: parsed.data.bio,
                },
                select: { id: true },
            });

            res.status(201).json(createDoctorResponseSchema.parse({ id: doctor.id }));
        },
    );

    router.post(
        "/accounts",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = createStaffRequestSchema.safeParse(req.body);

            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the details you entered");
            }

            const existing = await prisma.users.findFirst({
                where: { email: { equals: parsed.data.email, mode: "insensitive" } },
            });

            if (existing !== null) {
                throw new HttpError(409, "EMAIL_TAKEN", "Email is already in use");
            }

            const passwordHash = await hashPassword(parsed.data.password);

            const user = await prisma.users.create({
                data: {
                    name: parsed.data.name,
                    email: parsed.data.email,
                    password_hash: passwordHash,
                    role: parsed.data.role,
                },
            });

            res.status(201).json(createStaffResponseSchema.parse({ id: user.id }));
        },
    );

    router.patch(
        "/accounts/:id/status",
        requirePermission("account", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = updateAccountStatusSchema.safeParse(req.body);
            const id = Number(req.params.id);

            if (!parsed.success || !Number.isSafeInteger(id) || id < 1) {
                throw new HttpError(400, "VALIDATION_FAILED", "Invalid request");
            }

            const user = await prisma.users.findUnique({ where: { id } });

            if (user === null) {
                throw new HttpError(404, "NOT_FOUND", "Account not found");
            }

            await prisma.users.update({
                where: { id },
                data: { status: parsed.data.status },
            });
            await invalidateCachedUser(id);

            if (parsed.data.status === "SUSPENDED") {
                await prisma.refresh_tokens.updateMany({
                    where: { user_id: id, revoked_at: null },
                    data: { revoked_at: new Date() },
                });
            }

            res.sendStatus(204);
        },
    );

    return router;
};
