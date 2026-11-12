import {
    apiErrorResponseSchema,
    type InvoiceResponse,
    invoiceResponseSchema,
    postChargeRequestSchema,
    postSourceChargeRequestSchema,
    type RecordPaymentRequest,
    recordPaymentRequestSchema,
    type UnbilledLabChargesResponse,
    unbilledLabChargesResponseSchema,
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

const postInvoiceRequest = async (path: string, body: unknown): Promise<InvoiceResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    if (!response.ok) throw new BillingApiError(await getErrorMessage(response), response.status);
    return invoiceResponseSchema.parse(await response.json());
};

export const fetchUnbilledLabCharges = async (): Promise<UnbilledLabChargesResponse> => {
    const response = await authFetch(`${getApiBaseUrl()}/api/billing/lab-charges/unbilled`);
    if (!response.ok) throw new BillingApiError(await getErrorMessage(response), response.status);
    return unbilledLabChargesResponseSchema.parse(await response.json());
};

export const getOrCreateEncounterInvoice = (encounterId: number): Promise<InvoiceResponse> =>
    postInvoiceRequest(
        "/api/billing/invoices",
        postChargeRequestSchema.parse({ encounter_id: encounterId }),
    );

export const postLabChargeToInvoice = (
    encounterId: number,
    sourceId: number,
): Promise<InvoiceResponse> =>
    postInvoiceRequest(
        "/api/billing/charges/lab-test",
        postSourceChargeRequestSchema.parse({ encounter_id: encounterId, source_id: sourceId }),
    );
