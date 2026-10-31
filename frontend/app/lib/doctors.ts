import {
    apiErrorResponseSchema,
    type DoctorDirectoryResponse,
    doctorDirectoryDetailResponseSchema,
    doctorDirectoryResponseSchema,
} from "@hms/shared";
import { getApiBaseUrl } from "./auth";

export type DirectoryDoctor = DoctorDirectoryResponse["doctors"][number];
export type DirectorySpecialisation = DoctorDirectoryResponse["specialisations"][number];

export class DoctorDirectoryApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "DoctorDirectoryApiError";
        this.status = status;
    }
}

const request = async <T>(path: string, schema: { parse: (value: unknown) => T }): Promise<T> => {
    const response = await fetch(`${getApiBaseUrl()}${path}`);
    if (!response.ok) {
        let message = "Unable to load the doctor directory.";
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) {
                message = parsed.data.error.message;
            }
        } catch {
            // The response did not contain a readable error body.
        }
        throw new DoctorDirectoryApiError(message, response.status);
    }
    return schema.parse(await response.json());
};

export const fetchDoctors = (query: URLSearchParams): Promise<DoctorDirectoryResponse> =>
    request(`/api/doctors/directory?${query.toString()}`, doctorDirectoryResponseSchema);

export const fetchDoctor = (
    doctorId: string,
): Promise<ReturnType<typeof doctorDirectoryDetailResponseSchema.parse>> =>
    request(
        `/api/doctors/directory/${encodeURIComponent(doctorId)}`,
        doctorDirectoryDetailResponseSchema,
    );

export const departmentOptions = (
    specialisations: readonly DirectorySpecialisation[],
): Array<{ id: number; name: string }> =>
    Array.from(
        new Map(
            specialisations.map((specialisation) => [
                specialisation.department_id,
                { id: specialisation.department_id, name: specialisation.department },
            ]),
        ).values(),
    ).sort((left, right) => left.name.localeCompare(right.name));
