import { recordAudit } from "../audit/service.js";
import type { AuthenticatedPrincipal } from "../auth/middleware.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { HttpError } from "../http/errors.js";

type BillingClient = PrismaClient | Prisma.TransactionClient;
type ChargeSource = "CONSULTATION" | "LAB_TEST" | "BED_CHARGE";

interface ChargeInput {
    encounterId: number;
    sourceType: ChargeSource;
    sourceId: number;
}

interface ChargeDetails {
    patientId: number;
    description: string;
    quantity: number;
    unitPriceMinor: bigint;
}

export const validateEncounterAccess = async (
    prisma: PrismaClient,
    principal: AuthenticatedPrincipal,
    encounterId: number,
): Promise<void> => {
    const encounter = await prisma.appointments.findFirst({
        where: {
            id: encounterId,
            ...(principal.role === "DOCTOR"
                ? { doctors: { users: { id: principal.userId } } }
                : {}),
        },
        select: { id: true, status: true },
    });
    if (encounter === null) {
        throw new HttpError(404, "ENCOUNTER_NOT_FOUND", "Encounter was not found");
    }
    if (encounter.status === "CANCELLED") {
        throw new HttpError(
            409,
            "INVALID_ENCOUNTER_STATE",
            "Cannot access or bill a cancelled encounter",
        );
    }
};

export const listUnbilledLabCharges = async (prisma: PrismaClient) => {
    const [postedItems, items] = await Promise.all([
        prisma.invoice_line_items.findMany({
            where: { source_type: "LAB_TEST" },
            select: { source_id: true },
        }),
        prisma.lab_order_items.findMany({
            where: {
                lab_orders: {
                    consultations: {
                        appointments: {
                            status: { not: "CANCELLED" },
                            patients: { deleted_at: null },
                        },
                    },
                },
            },
            orderBy: { id: "asc" },
            select: {
                id: true,
                lab_orders: {
                    select: {
                        id: true,
                        status: true,
                        consultations: {
                            select: {
                                appointments: {
                                    select: {
                                        id: true,
                                        patients: { select: { name: true } },
                                        invoices: { select: { status: true } },
                                    },
                                },
                            },
                        },
                    },
                },
                lab_tests: { select: { name: true, price_minor: true } },
            },
        }),
    ]);
    const postedIds = new Set(postedItems.map((item) => item.source_id));
    return {
        charges: items.flatMap((item) => {
            const appointment = item.lab_orders.consultations.appointments;
            const invoice = appointment.invoices;
            if (postedIds.has(item.id) || (invoice !== null && invoice.status !== "DRAFT")) {
                return [];
            }
            return [
                {
                    source_id: item.id,
                    encounter_id: appointment.id,
                    order_id: item.lab_orders.id,
                    order_status: item.lab_orders.status,
                    patient_name: appointment.patients.name,
                    test_name: item.lab_tests.name,
                    price_minor: item.lab_tests.price_minor.toString(),
                },
            ];
        }),
    };
};

export const calculateLineAmount = (unitPriceMinor: bigint, quantity: number): bigint => {
    if (unitPriceMinor < 0n || !Number.isSafeInteger(quantity) || quantity <= 0) {
        throw new HttpError(400, "INVALID_AMOUNT", "Charge amounts must be positive integer paise");
    }
    return unitPriceMinor * BigInt(quantity);
};

export const calculateOutstandingMinor = (totalMinor: bigint, paidMinor: bigint): bigint => {
    if (totalMinor < 0n || paidMinor < 0n) {
        throw new HttpError(500, "INVALID_MONEY_STATE", "Stored money values cannot be negative");
    }
    return totalMinor > paidMinor ? totalMinor - paidMinor : 0n;
};

const assertMoney = (value: bigint): void => {
    if (value < 0n) {
        throw new HttpError(400, "INVALID_AMOUNT", "Money values cannot be negative");
    }
};

const getChargeDetails = async (tx: BillingClient, input: ChargeInput): Promise<ChargeDetails> => {
    if (input.sourceType === "CONSULTATION") {
        const consultation = await tx.consultations.findUnique({
            where: { id: input.sourceId },
            select: {
                appointment_id: true,
                appointments: {
                    select: {
                        patient_id: true,
                        doctors: { select: { consultation_fee_minor: true } },
                    },
                },
            },
        });
        if (consultation === null) {
            throw new HttpError(404, "CHARGE_NOT_FOUND", "Consultation was not found");
        }
        if (consultation.appointment_id !== input.encounterId) {
            throw new HttpError(
                409,
                "ENCOUNTER_PATIENT_MISMATCH",
                "Consultation does not belong to this encounter",
            );
        }
        assertMoney(consultation.appointments.doctors.consultation_fee_minor);
        return {
            patientId: consultation.appointments.patient_id,
            description: "Consultation fee",
            quantity: 1,
            unitPriceMinor: consultation.appointments.doctors.consultation_fee_minor,
        };
    }

    if (input.sourceType === "LAB_TEST") {
        const item = await tx.lab_order_items.findUnique({
            where: { id: input.sourceId },
            select: {
                lab_orders: {
                    select: {
                        patient_id: true,
                        consultations: { select: { appointment_id: true } },
                    },
                },
                lab_tests: { select: { name: true, price_minor: true } },
            },
        });
        if (item === null) {
            throw new HttpError(404, "CHARGE_NOT_FOUND", "Lab test was not found");
        }
        if (item.lab_orders.consultations.appointment_id !== input.encounterId) {
            throw new HttpError(
                409,
                "ENCOUNTER_PATIENT_MISMATCH",
                "Lab test does not belong to this encounter",
            );
        }
        assertMoney(item.lab_tests.price_minor);
        return {
            patientId: item.lab_orders.patient_id,
            description: `Lab test: ${item.lab_tests.name}`,
            quantity: 1,
            unitPriceMinor: item.lab_tests.price_minor,
        };
    }

    const admission = await tx.admissions.findUnique({
        where: { id: input.sourceId },
        select: {
            patient_id: true,
            admitted_at: true,
            discharged_at: true,
            beds: { select: { number: true, daily_charge_minor: true } },
        },
    });
    const encounter = await tx.appointments.findUnique({
        where: { id: input.encounterId },
        select: { patient_id: true },
    });
    if (encounter === null) {
        throw new HttpError(404, "ENCOUNTER_NOT_FOUND", "Encounter was not found");
    }
    if (admission === null) {
        throw new HttpError(404, "CHARGE_NOT_FOUND", "Admission was not found");
    }
    if (admission.patient_id !== encounter.patient_id) {
        throw new HttpError(
            409,
            "ENCOUNTER_PATIENT_MISMATCH",
            "Admission patient does not match encounter",
        );
    }
    assertMoney(admission.beds.daily_charge_minor);
    const end = admission.discharged_at ?? new Date();
    const quantity = Math.max(
        1,
        Math.ceil((end.getTime() - admission.admitted_at.getTime()) / 86_400_000),
    );
    return {
        patientId: admission.patient_id,
        description: `Bed charge: ${admission.beds.number}`,
        quantity,
        unitPriceMinor: admission.beds.daily_charge_minor,
    };
};

const invoiceSelect = {
    id: true,
    number: true,
    appointment_id: true,
    patient_id: true,
    status: true,
    total_minor: true,
    invoice_line_items: {
        orderBy: { id: "asc" as const },
        select: {
            id: true,
            source_type: true,
            source_id: true,
            description: true,
            quantity: true,
            unit_price_minor: true,
            amount_minor: true,
        },
    },
    payments: {
        orderBy: { id: "asc" as const },
        select: { id: true, amount_minor: true, method: true, reference: true, received_at: true },
    },
} as const;

type InvoiceRecord = Prisma.invoicesGetPayload<{ select: typeof invoiceSelect }>;

const toInvoiceResponse = (invoice: InvoiceRecord) => {
    const subtotal = invoice.invoice_line_items.reduce((sum, item) => sum + item.amount_minor, 0n);
    const paid = invoice.payments.reduce((sum, payment) => sum + payment.amount_minor, 0n);
    const outstanding = calculateOutstandingMinor(invoice.total_minor, paid);
    return {
        id: invoice.id,
        number: invoice.number,
        encounter_id: invoice.appointment_id,
        patient_id: invoice.patient_id,
        status: invoice.status,
        subtotal_minor: subtotal.toString(),
        total_minor: invoice.total_minor.toString(),
        outstanding_minor: outstanding.toString(),
        line_items: invoice.invoice_line_items.map((item) => ({
            ...item,
            source_type: item.source_type as ChargeSource,
            unit_price_minor: item.unit_price_minor.toString(),
            amount_minor: item.amount_minor.toString(),
        })),
        payments: invoice.payments.map((payment) => ({
            ...payment,
            amount_minor: payment.amount_minor.toString(),
            received_at: payment.received_at.toISOString(),
        })),
    };
};

const loadInvoiceResponse = async (prisma: PrismaClient, id: number) => {
    const invoice = await prisma.invoices.findUnique({ where: { id }, select: invoiceSelect });
    if (invoice === null) {
        throw new HttpError(404, "INVOICE_NOT_FOUND", "Invoice was not found");
    }
    return toInvoiceResponse(invoice);
};

export const issueInvoice = async (
    prisma: PrismaClient,
    invoiceId: number,
    actorUserId: number,
    ipAddress?: string,
) => {
    await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoices.findUnique({
            where: { id: invoiceId },
            select: { id: true, status: true, total_minor: true },
        });
        if (invoice === null) {
            throw new HttpError(404, "INVOICE_NOT_FOUND", "Invoice was not found");
        }
        if (invoice.status !== "DRAFT") {
            throw new HttpError(
                409,
                "INVALID_INVOICE_TRANSITION",
                "Only draft invoices can be issued",
            );
        }
        if (invoice.total_minor <= 0n) {
            throw new HttpError(
                409,
                "EMPTY_INVOICE",
                "An invoice needs a charge before it can be issued",
            );
        }
        const updated = await tx.invoices.updateMany({
            where: { id: invoiceId, status: "DRAFT" },
            data: { status: "ISSUED", issued_at: new Date() },
        });
        if (updated.count !== 1) {
            throw new HttpError(
                409,
                "INVALID_INVOICE_TRANSITION",
                "Invoice status changed before issue",
            );
        }
        await recordAudit(tx, {
            actorUserId,
            action: "UPDATE",
            entityType: "invoices",
            entityId: invoiceId,
            before: { status: invoice.status },
            after: { status: "ISSUED" },
            ipAddress,
        });
    });
    return loadInvoiceResponse(prisma, invoiceId);
};

export const cancelInvoice = async (
    prisma: PrismaClient,
    invoiceId: number,
    actorUserId: number,
    ipAddress?: string,
) => {
    const updated = await prisma.$transaction(async (tx) => {
        const invoice = await tx.invoices.findUnique({
            where: { id: invoiceId },
            select: { id: true, status: true },
        });
        if (invoice === null) return { count: 0, found: false };
        const changed = await tx.invoices.updateMany({
            where: { id: invoiceId, status: { in: ["DRAFT", "ISSUED"] } },
            data: { status: "CANCELLED" },
        });
        if (changed.count === 1) {
            await recordAudit(tx, {
                actorUserId,
                action: "UPDATE",
                entityType: "invoices",
                entityId: invoiceId,
                before: { status: invoice.status },
                after: { status: "CANCELLED" },
                ipAddress,
            });
        }
        return { count: changed.count, found: true };
    });
    if (updated.count !== 1) {
        if (!updated.found) {
            throw new HttpError(404, "INVOICE_NOT_FOUND", "Invoice was not found");
        }
        throw new HttpError(
            409,
            "INVALID_INVOICE_TRANSITION",
            "Only unpaid invoices can be cancelled",
        );
    }
    return loadInvoiceResponse(prisma, invoiceId);
};

export const recordPayment = async (
    prisma: PrismaClient,
    invoiceId: number,
    payment: { amountMinor: bigint; method: "CASH" | "CARD" | "UPI"; reference: string },
    receivedByUserId: number,
    ipAddress?: string,
) => {
    try {
        await prisma.$transaction(
            async (tx) => {
                const invoice = await tx.invoices.findUnique({
                    where: { id: invoiceId },
                    select: {
                        id: true,
                        status: true,
                        total_minor: true,
                        payments: { select: { amount_minor: true } },
                    },
                });
                if (invoice === null) {
                    throw new HttpError(404, "INVOICE_NOT_FOUND", "Invoice was not found");
                }
                if (invoice.status !== "ISSUED" && invoice.status !== "PARTIALLY_PAID") {
                    throw new HttpError(
                        409,
                        "INVALID_INVOICE_TRANSITION",
                        "Payments can only be recorded for issued invoices",
                    );
                }
                const paid = invoice.payments.reduce((sum, item) => sum + item.amount_minor, 0n);
                const outstanding = calculateOutstandingMinor(invoice.total_minor, paid);
                if (payment.amountMinor > outstanding) {
                    throw new HttpError(
                        409,
                        "PAYMENT_EXCEEDS_BALANCE",
                        "Payment exceeds the outstanding balance",
                    );
                }
                const created = await tx.payments.create({
                    data: {
                        invoice_id: invoiceId,
                        amount_minor: payment.amountMinor,
                        method: payment.method,
                        reference: payment.reference,
                        received_by_user_id: receivedByUserId,
                    },
                    select: { id: true },
                });
                await recordAudit(tx, {
                    actorUserId: receivedByUserId,
                    action: "CREATE",
                    entityType: "payments",
                    entityId: created.id,
                    after: {
                        invoice_id: invoiceId,
                        amount_minor: payment.amountMinor.toString(),
                        method: payment.method,
                        reference: payment.reference,
                    },
                    ipAddress,
                });
                const status = payment.amountMinor === outstanding ? "PAID" : "PARTIALLY_PAID";
                const updated = await tx.invoices.updateMany({
                    where: { id: invoiceId, status: invoice.status },
                    data: { status },
                });
                if (updated.count !== 1) {
                    throw new HttpError(
                        409,
                        "PAYMENT_CONFLICT",
                        "Invoice status changed during payment",
                    );
                }
                await recordAudit(tx, {
                    actorUserId: receivedByUserId,
                    action: "UPDATE",
                    entityType: "invoices",
                    entityId: invoiceId,
                    before: { status: invoice.status },
                    after: { status },
                    ipAddress,
                });
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new HttpError(
                409,
                "DUPLICATE_PAYMENT",
                "This payment reference was already recorded",
            );
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
            throw new HttpError(
                409,
                "PAYMENT_CONFLICT",
                "Invoice changed during payment; retry with the same reference",
            );
        }
        throw error;
    }
    return loadInvoiceResponse(prisma, invoiceId);
};

export const getOrCreateEncounterInvoice = async (
    prisma: PrismaClient,
    encounterId: number,
    actorUserId: number,
    ipAddress?: string,
) => {
    const encounter = await prisma.appointments.findUnique({
        where: { id: encounterId },
        select: { patient_id: true, status: true },
    });
    if (encounter === null) {
        throw new HttpError(404, "ENCOUNTER_NOT_FOUND", "Encounter was not found");
    }
    if (encounter.status === "CANCELLED") {
        throw new HttpError(
            409,
            "INVALID_ENCOUNTER_STATE",
            "Cannot create invoice for a cancelled encounter",
        );
    }
    let invoice: InvoiceRecord;
    try {
        invoice = await prisma.$transaction(async (tx) => {
            const existing = await tx.invoices.findUnique({
                where: { appointment_id: encounterId },
                select: { id: true },
            });
            const created = await tx.invoices.upsert({
                where: { appointment_id: encounterId },
                create: {
                    appointment_id: encounterId,
                    patient_id: encounter.patient_id,
                    number: `ENC-${encounterId}`,
                },
                update: {},
                select: invoiceSelect,
            });
            if (existing === null) {
                await recordAudit(tx, {
                    actorUserId,
                    action: "CREATE",
                    entityType: "invoices",
                    entityId: created.id,
                    after: { appointment_id: encounterId, patient_id: encounter.patient_id },
                    ipAddress,
                });
            }
            return created;
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            const existing = await prisma.invoices.findUnique({
                where: { appointment_id: encounterId },
                select: invoiceSelect,
            });
            if (existing !== null) {
                invoice = existing;
            } else {
                throw error;
            }
        } else {
            throw error;
        }
    }
    if (invoice.status !== "DRAFT") {
        throw new HttpError(409, "INVOICE_NOT_EDITABLE", "Only draft invoices can receive charges");
    }
    return toInvoiceResponse(invoice);
};

const postChargeInTransaction = async (
    tx: BillingClient,
    input: ChargeInput,
    actorUserId: number,
    ipAddress?: string,
): Promise<number> => {
    const existingCharge = await tx.invoice_line_items.findFirst({
        where: {
            source_type: input.sourceType,
            source_id: input.sourceId,
        },
        select: { id: true },
    });
    if (existingCharge !== null) {
        throw new HttpError(
            409,
            "DUPLICATE_CHARGE",
            `This ${input.sourceType} charge has already been posted`,
        );
    }

    const details = await getChargeDetails(tx, input);
    const existingInvoice = await tx.invoices.findUnique({
        where: { appointment_id: input.encounterId },
        select: { id: true },
    });
    const invoice = await tx.invoices.upsert({
        where: { appointment_id: input.encounterId },
        create: {
            appointment_id: input.encounterId,
            patient_id: details.patientId,
            number: `ENC-${input.encounterId}`,
        },
        update: {},
        select: { id: true, patient_id: true, status: true, total_minor: true },
    });
    if (invoice.patient_id !== details.patientId) {
        throw new HttpError(
            409,
            "ENCOUNTER_PATIENT_MISMATCH",
            "Charge patient does not match encounter",
        );
    }
    if (invoice.status !== "DRAFT") {
        throw new HttpError(409, "INVOICE_NOT_EDITABLE", "Only draft invoices can receive charges");
    }
    if (existingInvoice === null) {
        await recordAudit(tx, {
            actorUserId,
            action: "CREATE",
            entityType: "invoices",
            entityId: invoice.id,
            after: { appointment_id: input.encounterId, patient_id: details.patientId },
            ipAddress,
        });
    }
    const amount = calculateLineAmount(details.unitPriceMinor, details.quantity);
    const lineItem = await tx.invoice_line_items.create({
        data: {
            invoice_id: invoice.id,
            source_type: input.sourceType,
            source_id: input.sourceId,
            description: details.description,
            quantity: details.quantity,
            unit_price_minor: details.unitPriceMinor,
            amount_minor: amount,
        },
    });
    const updated = await tx.invoices.update({
        where: { id: invoice.id },
        data: { total_minor: { increment: amount } },
        select: { total_minor: true },
    });
    await recordAudit(tx, {
        actorUserId,
        action: "CREATE",
        entityType: "invoice_line_items",
        entityId: lineItem.id,
        after: {
            invoice_id: invoice.id,
            source_type: input.sourceType,
            source_id: input.sourceId,
            amount_minor: amount.toString(),
        },
        ipAddress,
    });
    await recordAudit(tx, {
        actorUserId,
        action: "UPDATE",
        entityType: "invoices",
        entityId: invoice.id,
        before: { total_minor: invoice.total_minor.toString() },
        after: { total_minor: updated.total_minor.toString() },
        ipAddress,
    });
    return invoice.id;
};

const translateDuplicateCharge = (error: unknown, input: ChargeInput): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const target = String(error.meta?.target ?? "");
        if (target.includes("source") || target.includes("uq_invoice_line_item_source")) {
            throw new HttpError(
                409,
                "DUPLICATE_CHARGE",
                `This ${input.sourceType} charge has already been posted`,
            );
        }
    }
    throw error;
};

export const postBedChargeInTransaction = async (
    tx: Prisma.TransactionClient,
    encounterId: number,
    admissionId: number,
    actorUserId: number,
    ipAddress?: string,
): Promise<void> => {
    const encounter = await tx.appointments.findUnique({
        where: { id: encounterId },
        select: { status: true },
    });
    if (encounter === null) {
        throw new HttpError(404, "ENCOUNTER_NOT_FOUND", "Encounter was not found");
    }
    if (encounter.status === "CANCELLED") {
        throw new HttpError(409, "INVALID_ENCOUNTER_STATE", "Cannot bill a cancelled encounter");
    }

    const input: ChargeInput = {
        encounterId,
        sourceId: admissionId,
        sourceType: "BED_CHARGE",
    };
    try {
        await postChargeInTransaction(tx, input, actorUserId, ipAddress);
    } catch (error) {
        translateDuplicateCharge(error, input);
    }
};

export const postCharge = async (
    prisma: PrismaClient,
    input: ChargeInput,
    actorUserId: number,
    ipAddress?: string,
) => {
    const encounter = await prisma.appointments.findUnique({
        where: { id: input.encounterId },
        select: { patient_id: true, status: true },
    });
    if (encounter === null) {
        throw new HttpError(404, "ENCOUNTER_NOT_FOUND", "Encounter was not found");
    }
    if (encounter.status === "CANCELLED") {
        throw new HttpError(409, "INVALID_ENCOUNTER_STATE", "Cannot bill a cancelled encounter");
    }

    let invoiceId: number;
    try {
        invoiceId = await prisma.$transaction((tx) =>
            postChargeInTransaction(tx, input, actorUserId, ipAddress),
        );
    } catch (error) {
        return translateDuplicateCharge(error, input);
    }

    const invoice = await prisma.invoices.findUnique({
        where: { id: invoiceId },
        select: invoiceSelect,
    });
    if (invoice === null) {
        throw new HttpError(500, "INVOICE_NOT_FOUND", "Invoice disappeared after charge posting");
    }
    return toInvoiceResponse(invoice);
};

export const postConsultationCharge = (
    prisma: PrismaClient,
    encounterId: number,
    sourceId: number,
    actorUserId: number,
    ipAddress?: string,
) =>
    postCharge(
        prisma,
        { encounterId, sourceId, sourceType: "CONSULTATION" },
        actorUserId,
        ipAddress,
    );

export const postLabCharge = (
    prisma: PrismaClient,
    encounterId: number,
    sourceId: number,
    actorUserId: number,
    ipAddress?: string,
) => postCharge(prisma, { encounterId, sourceId, sourceType: "LAB_TEST" }, actorUserId, ipAddress);

export const postBedCharge = (
    prisma: PrismaClient,
    encounterId: number,
    sourceId: number,
    actorUserId: number,
    ipAddress?: string,
) =>
    postCharge(prisma, { encounterId, sourceId, sourceType: "BED_CHARGE" }, actorUserId, ipAddress);
