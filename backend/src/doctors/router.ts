import {
    doctorAvailabilityListResponseSchema,
    doctorAvailabilityRequestSchema,
    doctorAvailabilityResponseSchema,
    doctorDirectoryDetailResponseSchema,
    doctorDirectoryQuerySchema,
    doctorDirectoryResponseSchema,
    doctorLeaveCreateResponseSchema,
    doctorLeaveListResponseSchema,
    doctorLeaveRequestSchema,
} from "@hms/shared";
import { type Request, type Response, Router } from "express";
import type { AuthConfig } from "../auth/config.js";
import { requireAuthentication, requirePermission } from "../auth/middleware.js";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";
import {
    listDoctorAvailability,
    listDoctorLeave,
    recordDoctorLeave,
    removeDoctorAvailability,
    saveDoctorAvailability,
} from "./scheduling.service.js";

const availabilityId = (value: string | string[] | undefined): number => {
    if (typeof value !== "string") {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid availability ID");
    }

    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid availability ID");
    }
    return id;
};

const directoryDoctorId = (value: string | string[] | undefined): number => {
    if (typeof value !== "string") {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid doctor ID");
    }
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) {
        throw new HttpError(400, "VALIDATION_FAILED", "Enter a valid doctor ID");
    }
    return id;
};

const dateString = (value: Date): string => value.toISOString().slice(0, 10);
const timeString = (value: Date): string => value.toISOString().slice(11, 16);

export const createDoctorRouter = (prisma: PrismaClient, authConfig: AuthConfig): Router => {
    const router = Router();

    router.get("/directory", async (req: Request, res: Response): Promise<void> => {
        const parsed = doctorDirectoryQuerySchema.safeParse(req.query);
        if (!parsed.success) {
            throw new HttpError(400, "VALIDATION_FAILED", "Check the doctor directory filters");
        }

        const { q, specialisation_id, department_id, sort, page, pageSize } = parsed.data;
        const where: Prisma.doctorsWhereInput = {
            status: { in: ["ACTIVE", "ON_LEAVE"] },
            ...(specialisation_id === undefined ? {} : { specialisation_id }),
            ...(department_id === undefined ? {} : { specialisations: { department_id } }),
            ...(q === undefined || q.length === 0
                ? {}
                : {
                      OR: [
                          { users: { is: { name: { contains: q, mode: "insensitive" } } } },
                          {
                              specialisations: {
                                  is: {
                                      OR: [
                                          { name: { contains: q, mode: "insensitive" } },
                                          {
                                              departments: {
                                                  is: {
                                                      name: { contains: q, mode: "insensitive" },
                                                  },
                                              },
                                          },
                                      ],
                                  },
                              },
                          },
                      ],
                  }),
        };
        const orderBy: Prisma.doctorsOrderByWithRelationInput[] =
            sort === "experience"
                ? [{ years_experience: "desc" }, { id: "asc" }]
                : sort === "fee"
                  ? [{ consultation_fee_minor: "asc" }, { id: "asc" }]
                  : [{ users: { name: "asc" } }, { id: "asc" }];

        const [records, total, specialisations] = await Promise.all([
            prisma.doctors.findMany({
                where,
                orderBy,
                skip: (page - 1) * pageSize,
                take: pageSize,
                select: {
                    id: true,
                    qualification: true,
                    registration_no: true,
                    years_experience: true,
                    consultation_fee_minor: true,
                    bio: true,
                    status: true,
                    users: { select: { name: true } },
                    specialisations: {
                        select: {
                            id: true,
                            name: true,
                            departments: { select: { id: true, name: true } },
                        },
                    },
                },
            }),
            prisma.doctors.count({ where }),
            prisma.specialisations.findMany({
                orderBy: { name: "asc" },
                select: {
                    id: true,
                    name: true,
                    departments: { select: { id: true, name: true } },
                },
            }),
        ]);

        res.json(
            doctorDirectoryResponseSchema.parse({
                doctors: records.map((doctor) => ({
                    id: doctor.id,
                    name: doctor.users.name,
                    specialisation_id: doctor.specialisations.id,
                    specialisation: doctor.specialisations.name,
                    department_id: doctor.specialisations.departments.id,
                    department: doctor.specialisations.departments.name,
                    qualification: doctor.qualification,
                    registration_no: doctor.registration_no,
                    years_experience: doctor.years_experience,
                    consultation_fee_minor: doctor.consultation_fee_minor.toString(),
                    bio: doctor.bio ?? "Doctor profile information is not available yet.",
                    status: doctor.status,
                })),
                specialisations: specialisations.map((specialisation) => ({
                    id: specialisation.id,
                    name: specialisation.name,
                    department_id: specialisation.departments.id,
                    department: specialisation.departments.name,
                })),
                page,
                pageSize,
                total,
            }),
        );
    });

    router.get("/directory/:doctorId", async (req: Request, res: Response): Promise<void> => {
        const doctor = await prisma.doctors.findFirst({
            where: {
                id: directoryDoctorId(req.params.doctorId),
                status: { in: ["ACTIVE", "ON_LEAVE"] },
            },
            select: {
                id: true,
                qualification: true,
                registration_no: true,
                years_experience: true,
                consultation_fee_minor: true,
                bio: true,
                status: true,
                users: { select: { name: true } },
                specialisations: {
                    select: {
                        id: true,
                        name: true,
                        departments: { select: { id: true, name: true } },
                    },
                },
                doctor_availability: {
                    orderBy: [{ day_of_week: "asc" }, { start_time: "asc" }],
                    select: {
                        id: true,
                        day_of_week: true,
                        start_time: true,
                        end_time: true,
                        slot_duration_min: true,
                        valid_from: true,
                        valid_to: true,
                    },
                },
                doctor_leave: {
                    orderBy: { start_date: "desc" },
                    select: { id: true, start_date: true, end_date: true, reason: true },
                },
            },
        });

        if (doctor === null) {
            throw new HttpError(404, "NOT_FOUND", "Doctor profile not found");
        }

        res.json(
            doctorDirectoryDetailResponseSchema.parse({
                doctor: {
                    id: doctor.id,
                    name: doctor.users.name,
                    specialisation_id: doctor.specialisations.id,
                    specialisation: doctor.specialisations.name,
                    department_id: doctor.specialisations.departments.id,
                    department: doctor.specialisations.departments.name,
                    qualification: doctor.qualification,
                    registration_no: doctor.registration_no,
                    years_experience: doctor.years_experience,
                    consultation_fee_minor: doctor.consultation_fee_minor.toString(),
                    bio: doctor.bio ?? "Doctor profile information is not available yet.",
                    status: doctor.status,
                },
                availability: doctor.doctor_availability.map((slot) => ({
                    id: slot.id,
                    day_of_week: slot.day_of_week,
                    start_time: timeString(slot.start_time),
                    end_time: timeString(slot.end_time),
                    slot_duration_min: slot.slot_duration_min,
                    valid_from: dateString(slot.valid_from),
                    valid_to: slot.valid_to === null ? null : dateString(slot.valid_to),
                })),
                leave: doctor.doctor_leave.map((leave) => ({
                    id: leave.id,
                    start_date: dateString(leave.start_date),
                    end_date: dateString(leave.end_date),
                    reason: leave.reason,
                })),
            }),
        );
    });

    router.use(requireAuthentication(prisma, authConfig));

    router.get(
        "/me/availability",
        requirePermission("doctor_schedule", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(
                doctorAvailabilityListResponseSchema.parse({
                    availability: await listDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                    ),
                }),
            );
        },
    );

    router.post(
        "/me/availability",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorAvailabilityRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the availability details");
            }

            res.status(201).json(
                doctorAvailabilityResponseSchema.parse(
                    await saveDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                    ),
                ),
            );
        },
    );

    router.put(
        "/me/availability/:availabilityId",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorAvailabilityRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the availability details");
            }

            res.json(
                doctorAvailabilityResponseSchema.parse(
                    await saveDoctorAvailability(
                        prisma,
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                        availabilityId(req.params.availabilityId),
                    ),
                ),
            );
        },
    );

    router.delete(
        "/me/availability/:availabilityId",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            await removeDoctorAvailability(
                prisma,
                res.locals.authenticatedUser.userId,
                availabilityId(req.params.availabilityId),
            );
            res.sendStatus(204);
        },
    );

    router.get(
        "/me/leave",
        requirePermission("doctor_schedule", "read"),
        async (_req: Request, res: Response): Promise<void> => {
            res.json(
                doctorLeaveListResponseSchema.parse({
                    leave: await listDoctorLeave(prisma, res.locals.authenticatedUser.userId),
                }),
            );
        },
    );

    router.post(
        "/me/leave",
        requirePermission("doctor_schedule", "write"),
        async (req: Request, res: Response): Promise<void> => {
            const parsed = doctorLeaveRequestSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "VALIDATION_FAILED", "Check the leave dates");
            }

            res.status(201).json(
                doctorLeaveCreateResponseSchema.parse(
                    await recordDoctorLeave(
                        prisma,
                        res.locals.authenticatedUser.userId,
                        parsed.data,
                        req.ip,
                    ),
                ),
            );
        },
    );

    return router;
};
