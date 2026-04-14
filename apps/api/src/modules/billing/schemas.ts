import { z } from "zod";

// ─── Existing (kept for backwards compat) ────────────────────────────────────
export const CreateInvoiceSchema = z.object({
  patientId: z.string().uuid(),
  amount: z.number().positive(),
  remarks: z.string().optional(),
});

// ─── Get invoice for a visit ──────────────────────────────────────────────────
export const GetInvoiceForVisitSchema = z.object({
  visitId: z.string().uuid(),
});

// ─── Add a line item to a draft invoice ──────────────────────────────────────
export const AddLineItemSchema = z.object({
  visitId: z.string().uuid(),
  billableItemId: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
  /** Code of the department adding this charge (e.g. "DOCTOR"). Used for own-line permission scoping. */
  departmentCode: z.string().min(1),
});

export const AddManualLineItemSchema = z.object({
  visitId: z.string().uuid(),
  serviceName: z.string().trim().min(1),
  amount: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
  departmentCode: z.string().min(1),
  note: z.string().trim().max(500).optional(),
});

export const GetStepChargeOptionsSchema = z.object({
  visitId: z.string().uuid(),
  priceBookId: z.number().int().positive().optional(),
});

export const UpsertStepChargeSchema = z.object({
  visitId: z.string().uuid(),
  departmentCode: z.string().min(1),
  priceBookId: z.number().int().positive(),
  billableItemId: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
  adjustmentAmount: z.number().int().default(0),
  note: z.string().trim().max(500).optional(),
});

export const UpdateManualLineItemSchema = z.object({
  lineItemId: z.number().int().positive(),
  departmentCode: z.string().min(1),
  serviceName: z.string().trim().min(1),
  amount: z.number().int().positive(),
  quantity: z.number().int().positive().default(1),
  note: z.string().trim().max(500).optional(),
});

// ─── Remove a line item from a draft invoice ─────────────────────────────────
export const RemoveLineItemSchema = z.object({
  lineItemId: z.number().int().positive(),
  /** The actor's current department code — used to enforce own-line rule. */
  departmentCode: z.string().min(1),
});

// ─── Issue invoice (DRAFT → ISSUED) ──────────────────────────────────────────
export const IssueInvoiceSchema = z.object({
  invoiceId: z.string().uuid(),
});

// ─── Record a payment ────────────────────────────────────────────────────────
export const RecordPaymentSchema = z
  .object({
    invoiceId: z.string().uuid(),
    amount: z.number().int().positive(),
    paymentMode: z.enum(["CASH", "MPESA", "CARD", "INSURANCE"]),
    externalReference: z.string().trim().max(255).optional(),
    notes: z.string().trim().max(1000).optional(),
    /** Required when `paymentMode` is INSURANCE (claim is filed under this payer). */
    insuranceProviderId: z.number().int().positive().optional(),
    insuranceProviderSchemeId: z.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentMode === "INSURANCE" && data.insuranceProviderId == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Insurance provider is required when payment method is insurance.",
        path: ["insuranceProviderId"],
      });
    }
  });

// ─── Inferred types ───────────────────────────────────────────────────────────
export type GetInvoiceForVisitInput = z.infer<typeof GetInvoiceForVisitSchema>;
export type AddLineItemInput = z.infer<typeof AddLineItemSchema>;
export type AddManualLineItemInput = z.infer<typeof AddManualLineItemSchema>;
export type GetStepChargeOptionsInput = z.infer<
  typeof GetStepChargeOptionsSchema
>;
export type UpsertStepChargeInput = z.infer<typeof UpsertStepChargeSchema>;
export type UpdateManualLineItemInput = z.infer<
  typeof UpdateManualLineItemSchema
>;
export type RemoveLineItemInput = z.infer<typeof RemoveLineItemSchema>;
export type IssueInvoiceInput = z.infer<typeof IssueInvoiceSchema>;
export type RecordPaymentInput = z.infer<typeof RecordPaymentSchema>;
