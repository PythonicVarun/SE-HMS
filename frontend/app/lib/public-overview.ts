import {
    apiErrorResponseSchema,
    type PublicOverviewResponse,
    publicOverviewResponseSchema,
} from "@hms/shared";
import { getApiBaseUrl } from "./auth";

export const fetchPublicOverview = async (): Promise<PublicOverviewResponse> => {
    const response = await fetch(`${getApiBaseUrl()}/api/public/overview`);
    if (!response.ok) {
        let message = "Unable to load hospital information.";
        try {
            const body: unknown = await response.json();
            const parsed = apiErrorResponseSchema.safeParse(body);
            if (parsed.success) message = parsed.data.error.message;
        } catch {
            // Use the default message when the API response has no readable JSON body.
        }
        throw new Error(message);
    }
    return publicOverviewResponseSchema.parse(await response.json());
};
