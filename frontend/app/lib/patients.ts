import {
    apiErrorResponseSchema,
    type PatientListResponse,
    type PatientProfileResponse,
    patientListResponseSchema,
    patientProfileResponseSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class PatientApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "PatientApiError";
        this.status = status;
    }
}

const requestPatientData = async <T>(
    path: string,
    schema: { parse: (value: unknown) => T },
): Promise<T> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`);

    if (!response.ok) {
        let message = "Unable to load patient records";

        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) {
                message = parsed.data.error.message;
            }
        } catch {
            // The API response did not contain a readable error body.
        }

        throw new PatientApiError(message, response.status);
    }

    const body: unknown = await response.json();
    return schema.parse(body);
};

export const fetchPatients = async (query: URLSearchParams): Promise<PatientListResponse> =>
    requestPatientData(`/api/patients?${query.toString()}`, patientListResponseSchema);

export const fetchPatientProfile = async (identifier: string): Promise<PatientProfileResponse> =>
    requestPatientData(
        `/api/patients/${encodeURIComponent(identifier)}`,
        patientProfileResponseSchema,
    );

export const fetchCurrentPatientProfile = async (): Promise<PatientProfileResponse> => {
    const query = new URLSearchParams({ page: "1", pageSize: "1" });
    const { patients } = await fetchPatients(query);
    const patient = patients[0];

    if (patient === undefined) {
        throw new PatientApiError("Your patient record could not be found.", 404);
    }

    return fetchPatientProfile(String(patient.id));
};
