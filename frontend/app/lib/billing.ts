import {
    apiErrorResponseSchema,
    type InvoiceResponse,
    invoiceResponseSchema,
    type RecordPaymentRequest,
    recordPaymentRequestSchema,
} from "@hms/shared";
import { authFetch, getApiBaseUrl } from "./auth";

export class BillingApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = "BillingApiError";
        this.status = status;
    }
}

const getErrorMessage = async (response: Response): Promise<string> => {
    try {
        const parsed = apiErrorResponseSchema.safeParse(await response.json());
        if (parsed.success) {
            return parsed.data.error.message;
        }
    } catch {
        return "The billing service returned an unreadable error.";
    }
    return `Billing request failed (${response.status}).`;
};

export const recordInvoicePayment = async (
    invoiceId: number,
    input: RecordPaymentRequest,
): Promise<InvoiceResponse> => {
    const response = await authFetch(
        `${getApiBaseUrl()}/api/billing/invoices/${invoiceId}/payments`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(recordPaymentRequestSchema.parse(input)),
        },
    );

    if (!response.ok) {
        throw new BillingApiError(await getErrorMessage(response), response.status);
    }

    return invoiceResponseSchema.parse(await response.json());
};
