"use client";

export type ClinicalFieldType =
  | "text"
  | "textarea"
  | "richtext"
  | "checkbox"
  | "select";

export type ClinicalTemplateField = {
  key: string;
  label: string;
  type: ClinicalFieldType;
  placeholder?: string;
  options?: string[];
  required?: boolean;
};

export type ClinicalTemplateSchema = {
  fields: ClinicalTemplateField[];
};

export type ClinicalTemplateDefinition = {
  departmentCode?: string;
  name?: string;
  schema: unknown;
};

export type ClinicalTemplateStep = {
  departmentCode: string;
  template: ClinicalTemplateDefinition | null;
};

export type CashierBillingActions = {
  invoiceId: string;
  canIssueInvoice: boolean;
  canRecordPayment: boolean;
  issueInvoicePending: boolean;
  recordPaymentPending: boolean;
  onIssueInvoice: () => Promise<void>;
  onRecordPayment: (input: {
    amount: number;
    paymentMode: "CASH" | "MPESA" | "CARD" | "INSURANCE";
    externalReference?: string;
    notes?: string;
    insuranceProviderId?: number;
    insuranceProviderSchemeId?: number;
  }) => Promise<{
    receiptNumber: string;
    paymentMode: "CASH" | "MPESA" | "CARD" | "INSURANCE";
    externalReference?: string | null;
    notes?: string | null;
    collectedAt?: string | Date | null;
  }>;
};

export type InvoiceSummary = {
  invoiceId?: string;
  hospitalName?: string;
  branchName?: string;
  totalAmount: number;
  amountPaid: number;
  status: string;
  lineItemsCount: number;
  ticketNumber?: string;
  patientLabel?: string;
  lineItems?: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
    departmentCode?: string | null;
  }>;
  payments?: Array<{
    id: number;
    amount: number;
    paymentMode: string;
    receiptNumber: string;
    externalReference?: string | null;
    notes?: string | null;
    collectedAt: Date | string;
    collectorName: string;
    collectorRoleSnapshot: string;
  }>;
};
