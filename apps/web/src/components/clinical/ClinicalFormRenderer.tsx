"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Badge } from "@visyx/ui/badge";
import { Button } from "@visyx/ui/button";
import { Calendar } from "@visyx/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Checkbox } from "@visyx/ui/checkbox";
import { cn } from "@visyx/ui/cn";
import { Input } from "@visyx/ui/input";
import { Label } from "@visyx/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@visyx/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@visyx/ui/select";
import { Textarea } from "@visyx/ui/textarea";
import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { SimpleRichTextEditor } from "@/components/rich-text";

type ClinicalFieldType =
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
  // Stored in DB as JSONB, validated/coerced at runtime by this renderer.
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
    receiptNumber: string;
    externalReference?: string;
    notes?: string;
  }) => Promise<void>;
};

type ClinicalFormRendererProps = {
  steps: ClinicalTemplateStep[];
  currentStepIndex: number;
  savedDepartmentCodes?: Set<string>;
  invoiceSummary?: {
    invoiceId?: string;
    totalAmount: number;
    amountPaid: number;
    status: string;
    lineItemsCount: number;
    /** Receipt header */
    ticketNumber?: string;
    patientLabel?: string;
    /** Line-by-line for receipt body */
    lineItems?: Array<{
      description: string;
      quantity: number;
      unitPrice: number;
      total: number;
      departmentCode?: string | null;
    }>;
    /** Recorded payments (collector audit) */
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
  /** Issue invoice (close) + record payment — cashier step only */
  cashierBilling?: CashierBillingActions;
  stepChargeTotals?: Record<string, number>;
  existingManualChargeByDepartmentCode?: Record<
    string,
    {
      lineItemId: number;
      serviceName: string;
      amount: number;
      quantity: number;
      note?: string;
    }
  >;
  /**
   * Current saved submissions for each step (used for read-only rendering and as
   * the editable step's initial values).
   */
  initialDataByDepartmentCode?: Record<
    string,
    Record<string, unknown> | undefined
  >;
  onSave: (payload: {
    departmentCode: string;
    data: Record<string, unknown>;
    lineItemIdToUpdate?: number;
    charge?:
      | {
          serviceName: string;
          amount: number;
          quantity: number;
          note?: string;
        }
      | undefined;
  }) => Promise<void> | void;
};

function coerceTemplateSchema(
  template: ClinicalTemplateDefinition | null,
): ClinicalTemplateSchema | null {
  if (!template) return null;
  const schema = template.schema as any;
  if (!schema || typeof schema !== "object") return null;
  if (!Array.isArray(schema.fields)) return null;
  const fields = schema.fields.filter(
    (f: any) => typeof f?.key === "string" && typeof f?.label === "string",
  );
  return { fields };
}

function getFallbackSchema(): ClinicalTemplateSchema {
  return {
    fields: [
      {
        key: "notes",
        label: "Notes",
        type: "richtext",
        placeholder: "Add notes…",
      },
    ],
  };
}

function buildZodShape(fields: ClinicalTemplateField[]) {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    if (field.type === "checkbox") {
      shape[field.key] = z.boolean();
      continue;
    }

    shape[field.key] = z.string();
  }

  return z.object(shape);
}

function formatMoneyKes(amount: number) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function getDefaultValueForField(
  field: ClinicalTemplateField,
  existing?: unknown,
) {
  const v = existing as any;
  if (v !== undefined && v !== null) return v;
  if (field.type === "checkbox") return false;
  return "";
}

export function ClinicalFormRenderer({
  steps,
  currentStepIndex,
  savedDepartmentCodes,
  invoiceSummary,
  stepChargeTotals,
  existingManualChargeByDepartmentCode,
  initialDataByDepartmentCode,
  onSave,
  cashierBilling,
}: ClinicalFormRendererProps) {
  const currentDepartmentCode = steps[currentStepIndex]?.departmentCode ?? "";
  const isReceptionStage = currentDepartmentCode === "RECEPTION";

  const visibleSteps = React.useMemo(() => {
    if (!isReceptionStage) return steps;
    // Reception should only see their own stage + cashier stage.
    return steps.filter(
      (step) =>
        step.departmentCode === "RECEPTION" ||
        step.departmentCode === "CASHIER",
    );
  }, [isReceptionStage, steps]);

  const [activeDepartmentCode, setActiveDepartmentCode] =
    React.useState<string>(visibleSteps[0]?.departmentCode ?? "");
  const [chargeFee, setChargeFee] = React.useState(false);
  const [chargeServiceName, setChargeServiceName] = React.useState("");
  const [chargeAmount, setChargeAmount] = React.useState("");
  const [chargeQuantity, setChargeQuantity] = React.useState("1");
  const [chargeNote, setChargeNote] = React.useState("");

  const [payMode, setPayMode] = React.useState<
    "CASH" | "MPESA" | "CARD" | "INSURANCE"
  >("CASH");
  const [payReceipt, setPayReceipt] = React.useState("");
  const [payExternalRef, setPayExternalRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");

  React.useEffect(() => {
    setPayReceipt("");
    setPayExternalRef("");
    setPayNotes("");
    setPayMode("CASH");
  }, [invoiceSummary?.invoiceId, invoiceSummary?.status]);

  React.useEffect(() => {
    if (!visibleSteps.length) {
      setActiveDepartmentCode("");
      return;
    }
    const hasActive = visibleSteps.some(
      (s) => s.departmentCode === activeDepartmentCode,
    );
    if (!hasActive) {
      setActiveDepartmentCode(visibleSteps[0]!.departmentCode);
    }
  }, [activeDepartmentCode, visibleSteps]);

  const editableStep =
    visibleSteps.find((s) => s.departmentCode === activeDepartmentCode) ?? null;
  const existingChargeForActiveStep =
    existingManualChargeByDepartmentCode?.[editableStep?.departmentCode ?? ""];
  const editableTemplateSchema = React.useMemo(
    () =>
      coerceTemplateSchema(editableStep ? editableStep.template : null) ??
      getFallbackSchema(),
    [editableStep?.departmentCode, editableStep?.template],
  );

  type EditableValues = Record<string, unknown>;
  const defaultValues = React.useMemo(() => {
    const departmentCode = editableStep?.departmentCode;
    const existing = departmentCode
      ? initialDataByDepartmentCode?.[departmentCode]
      : undefined;
    const out: EditableValues = {};
    for (const field of editableTemplateSchema.fields) {
      out[field.key] = getDefaultValueForField(field, existing?.[field.key]);
    }
    return out;
  }, [
    editableStep?.departmentCode,
    editableTemplateSchema,
    initialDataByDepartmentCode,
  ]);

  const formSchema = React.useMemo(
    () => buildZodShape(editableTemplateSchema.fields),
    [editableTemplateSchema],
  );

  const form = useForm<EditableValues>({
    resolver: zodResolver(formSchema),
    defaultValues,
    mode: "onBlur",
  });

  // When templates/initial data changes, ensure the editable form resets.
  React.useEffect(() => {
    form.reset(defaultValues);
    setChargeFee(Boolean(existingChargeForActiveStep));
    setChargeServiceName(existingChargeForActiveStep?.serviceName ?? "");
    setChargeAmount(
      existingChargeForActiveStep
        ? String(existingChargeForActiveStep.amount)
        : "",
    );
    setChargeQuantity(
      existingChargeForActiveStep
        ? String(existingChargeForActiveStep.quantity)
        : "1",
    );
    setChargeNote(existingChargeForActiveStep?.note ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    formSchema,
    defaultValues,
    editableStep?.departmentCode,
    existingChargeForActiveStep?.lineItemId,
  ]);

  const handleSave = form.handleSubmit(async (values) => {
    if (!editableStep) return;
    const data: Record<string, unknown> = {};
    for (const field of editableTemplateSchema.fields) {
      data[field.key] = values[field.key];
    }
    let charge:
      | {
          serviceName: string;
          amount: number;
          quantity: number;
          note?: string;
        }
      | undefined;
    if (chargeFee) {
      const amount = Number(chargeAmount);
      const quantity = Number(chargeQuantity);
      if (
        !chargeServiceName.trim() ||
        !Number.isInteger(amount) ||
        amount <= 0
      ) {
        return;
      }
      if (!Number.isInteger(quantity) || quantity <= 0) {
        return;
      }
      charge = {
        serviceName: chargeServiceName.trim(),
        amount,
        quantity,
        note: chargeNote.trim() || undefined,
      };
    }
    await onSave({
      departmentCode: editableStep.departmentCode,
      data,
      lineItemIdToUpdate: existingChargeForActiveStep?.lineItemId,
      charge,
    });
  });

  const currentEditableDepartmentCode = editableStep?.departmentCode;
  const activeStepCode = editableStep?.departmentCode ?? "";
  const isActiveStepSaved = savedDepartmentCodes?.has(activeStepCode) ?? false;
  const activeStepChargeTotal = stepChargeTotals?.[activeStepCode] ?? 0;
  const isInvoiceSettled = invoiceSummary?.status === "PAID";
  const completedCount = (steps ?? []).filter((s) =>
    savedDepartmentCodes?.has(s.departmentCode),
  ).length;

  return (
    <div className="space-y-4">
      {visibleSteps.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No visible steps for the current access rules.
          </CardContent>
        </Card>
      ) : null}

      {/* Step navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {visibleSteps.map((s, idx) => {
          const isCurrent = s.departmentCode === currentDepartmentCode;
          const isActive = s.departmentCode === activeDepartmentCode;
          const isSaved = savedDepartmentCodes?.has(s.departmentCode) ?? false;
          return (
            <Button
              key={s.departmentCode}
              type="button"
              variant={isActive ? "default" : "outline"}
              size="sm"
              className="rounded-full"
              onClick={() => setActiveDepartmentCode(s.departmentCode)}
            >
              <span>
                {idx + 1}. {s.departmentCode}
              </span>
              {isSaved ? (
                <Badge className="ml-2 bg-green-600 text-white hover:bg-green-600">
                  Saved
                </Badge>
              ) : (
                <Badge className="ml-2 bg-yellow-500 text-black hover:bg-yellow-500">
                  Pending
                </Badge>
              )}
              {isCurrent ? <Badge variant="outline">Current</Badge> : null}
            </Button>
          );
        })}
      </div>
      <Card>
        <CardContent className="py-3 text-sm text-muted-foreground">
          Workflow progress: {completedCount}/{steps.length} steps saved.
        </CardContent>
      </Card>

      {editableStep && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Editing: {currentEditableDepartmentCode}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="flex flex-wrap gap-3">
                {editableTemplateSchema.fields.map((field) => {
                  const fieldKey = field.key;
                  if (field.type === "checkbox") {
                    return (
                      <label
                        key={fieldKey}
                        htmlFor={fieldKey}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md border px-3 py-2",
                          "sm:w-[calc(50%-0.5rem)]",
                          "cursor-pointer transition-colors hover:bg-muted/40",
                        )}
                      >
                        <Controller
                          name={fieldKey}
                          control={form.control}
                          render={({ field: rhfField }) => (
                            <Checkbox
                              id={fieldKey}
                              checked={rhfField.value === true}
                              onCheckedChange={(v) =>
                                rhfField.onChange(v === true)
                              }
                              className="data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                            />
                          )}
                        />
                        <Label
                          htmlFor={fieldKey}
                          className="cursor-pointer select-none text-sm"
                        >
                          {field.label}
                        </Label>
                      </label>
                    );
                  }

                  if (field.type === "select") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <div className="w-full space-y-2" key={fieldKey}>
                            <Label htmlFor={fieldKey}>{field.label}</Label>
                            <Select
                              value={
                                typeof rhfField.value === "string"
                                  ? rhfField.value
                                  : ""
                              }
                              onValueChange={(v) => rhfField.onChange(v)}
                            >
                              <SelectTrigger
                                id={fieldKey}
                                className="bg-background"
                              >
                                <SelectValue
                                  placeholder={field.placeholder ?? "Select…"}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {(field.options ?? []).map((opt) => (
                                  <SelectItem key={opt} value={opt}>
                                    {opt}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      />
                    );
                  }

                  if (field.type === "richtext" || field.type === "textarea") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <div className="w-full">
                            <SimpleRichTextEditor
                              id={fieldKey}
                              label={field.label}
                              value={
                                typeof rhfField.value === "string"
                                  ? rhfField.value
                                  : ""
                              }
                              onChange={rhfField.onChange}
                              placeholder={field.placeholder}
                            />
                          </div>
                        )}
                      />
                    );
                  }

                  if (field.type === "text" && fieldKey === "followUpDate") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => {
                          const rawValue =
                            typeof rhfField.value === "string"
                              ? rhfField.value
                              : "";
                          const selectedDate = rawValue
                            ? new Date(rawValue)
                            : undefined;
                          const validSelectedDate =
                            selectedDate &&
                            !Number.isNaN(selectedDate.getTime())
                              ? selectedDate
                              : undefined;

                          return (
                            <div className="w-full space-y-2">
                              <Label htmlFor={fieldKey}>{field.label}</Label>
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    id={fieldKey}
                                    type="button"
                                    variant="outline"
                                    className={cn(
                                      "w-full justify-start text-left font-normal bg-background",
                                      !validSelectedDate &&
                                        "text-muted-foreground",
                                    )}
                                  >
                                    <CalendarDays className="mr-2 h-4 w-4" />
                                    {validSelectedDate
                                      ? format(validSelectedDate, "PPP")
                                      : "Pick a follow-up date"}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-auto p-0"
                                  align="start"
                                >
                                  <Calendar
                                    mode="single"
                                    selected={validSelectedDate}
                                    onSelect={(date) => {
                                      if (!date) {
                                        rhfField.onChange("");
                                        return;
                                      }
                                      rhfField.onChange(
                                        format(date, "yyyy-MM-dd"),
                                      );
                                    }}
                                    initialFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </div>
                          );
                        }}
                      />
                    );
                  }

                  return (
                    <div key={fieldKey} className="w-full space-y-2">
                      <Label htmlFor={fieldKey}>{field.label}</Label>
                      <Controller
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <Input
                            id={fieldKey}
                            className="bg-background"
                            placeholder={field.placeholder}
                            value={
                              typeof rhfField.value === "string"
                                ? rhfField.value
                                : ""
                            }
                            onChange={(e) => rhfField.onChange(e.target.value)}
                          />
                        )}
                      />
                    </div>
                  );
                })}
              </div>

              <Card className="border-dashed">
                <CardHeader>
                  <CardTitle className="text-sm">Stage Charges</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {isInvoiceSettled ? (
                    <div className="rounded-md border bg-muted/40 p-3 text-sm">
                      <p className="font-medium">Saved charge summary</p>
                      <p className="text-muted-foreground">
                        Total charged on this step: {activeStepChargeTotal}
                      </p>
                      <p className="text-muted-foreground">
                        Invoice already settled; charges are locked.
                      </p>
                    </div>
                  ) : (
                    <>
                      {isActiveStepSaved ? (
                        <div className="rounded-md border bg-muted/40 p-3 text-sm">
                          <p className="font-medium">
                            This step is saved. You can still edit the fee.
                          </p>
                          <p className="text-muted-foreground">
                            Current saved amount: {activeStepChargeTotal}
                          </p>
                        </div>
                      ) : null}
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={chargeFee}
                          onCheckedChange={(v) => setChargeFee(v === true)}
                        />
                        <span className="text-sm">
                          Charge fee for this stage
                        </span>
                      </div>

                      {chargeFee ? (
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="space-y-2 md:col-span-2">
                            <Label>Service/Item name</Label>
                            <Input
                              value={chargeServiceName}
                              onChange={(e) =>
                                setChargeServiceName(e.target.value)
                              }
                              placeholder="e.g. Consultation review"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Amount</Label>
                            <Input
                              type="number"
                              min={1}
                              value={chargeAmount}
                              onChange={(e) => setChargeAmount(e.target.value)}
                              placeholder="0"
                            />
                          </div>
                          <div className="space-y-2">
                            <Label>Quantity</Label>
                            <Input
                              type="number"
                              min={1}
                              value={chargeQuantity}
                              onChange={(e) =>
                                setChargeQuantity(e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-2 md:col-span-2">
                            <Label>Charge note (optional)</Label>
                            <Input
                              value={chargeNote}
                              onChange={(e) => setChargeNote(e.target.value)}
                              placeholder="Reason or context for this charge"
                            />
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </CardContent>
              </Card>

              {currentEditableDepartmentCode === "CASHIER" && invoiceSummary ? (
                <div className="space-y-4">
                  <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
                    {/* Receipt-style top edge */}
                    <div
                      className="h-1.5 border-b border-dashed border-border bg-muted/40"
                      aria-hidden
                    />
                    <div className="border-b border-dashed border-border/80 px-5 pb-4 pt-5">
                      <p className="text-center font-semibold uppercase tracking-[0.2em] text-muted-foreground text-xs">
                        Invoice summary
                      </p>
                      <p className="mt-2 text-center text-lg font-semibold tracking-tight">
                        {formatMoneyKes(invoiceSummary.totalAmount)}
                      </p>
                      <p className="mt-1 text-center text-xs text-muted-foreground">
                        {invoiceSummary.status === "PAID"
                          ? "Paid in full"
                          : invoiceSummary.status === "ISSUED"
                            ? "Awaiting payment"
                            : `Status: ${invoiceSummary.status}`}
                      </p>
                      {(invoiceSummary.ticketNumber ||
                        invoiceSummary.patientLabel) && (
                        <dl className="mt-4 space-y-1.5 text-xs text-muted-foreground">
                          {invoiceSummary.ticketNumber ? (
                            <div className="flex justify-between gap-4">
                              <dt className="shrink-0">Ticket</dt>
                              <dd className="text-right font-medium text-foreground tabular-nums">
                                {invoiceSummary.ticketNumber}
                              </dd>
                            </div>
                          ) : null}
                          {invoiceSummary.patientLabel ? (
                            <div className="flex justify-between gap-4">
                              <dt className="shrink-0">Patient</dt>
                              <dd className="text-right font-medium text-foreground">
                                {invoiceSummary.patientLabel}
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                      )}
                    </div>

                    <div className="px-5 py-4">
                      <div className="mb-3 flex items-baseline justify-between border-b border-border pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        <span>Description</span>
                        <span className="tabular-nums">Amount</span>
                      </div>
                      <ul className="space-y-2.5">
                        {(invoiceSummary.lineItems?.length ?? 0) > 0 ? (
                          invoiceSummary.lineItems!.map((line, i) => (
                            <li
                              key={`${line.description}-${i}`}
                              className="flex gap-3 text-sm leading-snug"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-foreground">
                                  {line.description}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {line.quantity} ×{" "}
                                  {formatMoneyKes(line.unitPrice)}
                                  {line.departmentCode
                                    ? ` · ${line.departmentCode}`
                                    : ""}
                                </p>
                              </div>
                              <span className="shrink-0 tabular-nums font-medium text-foreground">
                                {formatMoneyKes(line.total)}
                              </span>
                            </li>
                          ))
                        ) : (
                          <li className="text-sm text-muted-foreground">
                            No line items yet. Add charges from earlier steps or
                            below.
                          </li>
                        )}
                      </ul>
                    </div>

                    <div className="space-y-0 border-t-2 border-border bg-muted/30 px-5 py-4">
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Subtotal</span>
                        <span className="tabular-nums font-medium">
                          {formatMoneyKes(invoiceSummary.totalAmount)}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between text-sm">
                        <span className="text-muted-foreground">
                          Amount paid
                        </span>
                        <span className="tabular-nums font-medium text-foreground">
                          {formatMoneyKes(invoiceSummary.amountPaid)}
                        </span>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-border pt-3">
                        <span className="text-sm font-semibold uppercase tracking-wide text-foreground">
                          Balance due
                        </span>
                        <span className="text-xl font-bold tabular-nums tracking-tight">
                          {formatMoneyKes(
                            Math.max(
                              0,
                              invoiceSummary.totalAmount -
                                invoiceSummary.amountPaid,
                            ),
                          )}
                        </span>
                      </div>
                      <p className="mt-3 text-center text-[11px] text-muted-foreground">
                        {invoiceSummary.lineItemsCount} line item
                        {invoiceSummary.lineItemsCount === 1 ? "" : "s"} ·
                        settle once at cashier
                      </p>
                    </div>
                  </div>

                  {(invoiceSummary.payments?.length ?? 0) > 0 ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">
                          Payment history (audit)
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3 text-sm">
                        {invoiceSummary.payments!.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-md border border-border/80 bg-muted/20 p-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <span className="font-semibold tabular-nums">
                                {formatMoneyKes(p.amount)}
                              </span>
                              <Badge variant="outline">{p.paymentMode}</Badge>
                            </div>
                            <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                              <div className="flex justify-between gap-2">
                                <dt>Receipt / ref</dt>
                                <dd className="text-right font-medium text-foreground">
                                  {p.receiptNumber}
                                </dd>
                              </div>
                              {p.externalReference ? (
                                <div className="flex justify-between gap-2">
                                  <dt>Transaction code</dt>
                                  <dd className="text-right font-medium text-foreground">
                                    {p.externalReference}
                                  </dd>
                                </div>
                              ) : null}
                              <div className="flex justify-between gap-2">
                                <dt>Collected by</dt>
                                <dd className="text-right text-foreground">
                                  {p.collectorName}
                                  <span className="text-muted-foreground">
                                    {" "}
                                    ({p.collectorRoleSnapshot})
                                  </span>
                                </dd>
                              </div>
                              <div className="flex justify-between gap-2">
                                <dt>When</dt>
                                <dd className="text-right">
                                  {typeof p.collectedAt === "string"
                                    ? p.collectedAt
                                    : format(p.collectedAt, "yyyy-MM-dd HH:mm")}
                                </dd>
                              </div>
                              {p.notes ? (
                                <div className="pt-1 text-foreground">
                                  Note: {p.notes}
                                </div>
                              ) : null}
                            </dl>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  ) : null}

                  {cashierBilling && invoiceSummary.status === "DRAFT" ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">
                          Close invoice (finalize bill)
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="text-sm text-muted-foreground">
                          Lock line items and move to payment. No further charge
                          edits after this until cashier adjustments (if
                          permitted).
                        </p>
                        {cashierBilling.canIssueInvoice ? (
                          <Button
                            type="button"
                            disabled={cashierBilling.issueInvoicePending}
                            onClick={() => void cashierBilling.onIssueInvoice()}
                          >
                            {cashierBilling.issueInvoicePending
                              ? "Closing…"
                              : "Close invoice & issue bill"}
                          </Button>
                        ) : (
                          <p className="text-sm text-amber-700 dark:text-amber-400">
                            You need billing permission to close this invoice.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ) : null}

                  {cashierBilling &&
                  invoiceSummary.status === "ISSUED" &&
                  Math.max(
                    0,
                    invoiceSummary.totalAmount - invoiceSummary.amountPaid,
                  ) > 0 ? (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-sm">
                          Record payment (who collects is saved)
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="rounded-md border bg-muted/30 p-3 text-sm">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">
                              Amount to collect (full balance)
                            </span>
                            <span className="font-bold tabular-nums">
                              {formatMoneyKes(
                                Math.max(
                                  0,
                                  invoiceSummary.totalAmount -
                                    invoiceSummary.amountPaid,
                                ),
                              )}
                            </span>
                          </div>
                        </div>
                        {cashierBilling.canRecordPayment ? (
                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                              <Label>Payment method</Label>
                              <Select
                                value={payMode}
                                onValueChange={(v) =>
                                  setPayMode(
                                    v as
                                      | "CASH"
                                      | "MPESA"
                                      | "CARD"
                                      | "INSURANCE",
                                  )
                                }
                              >
                                <SelectTrigger className="bg-background">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="CASH">Cash</SelectItem>
                                  <SelectItem value="MPESA">M-Pesa</SelectItem>
                                  <SelectItem value="CARD">Card</SelectItem>
                                  <SelectItem value="INSURANCE">
                                    Insurance
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="space-y-2">
                              <Label>Receipt number</Label>
                              <Input
                                className="bg-background"
                                value={payReceipt}
                                onChange={(e) => setPayReceipt(e.target.value)}
                                placeholder="Official receipt #"
                              />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                              <Label>Transaction / external reference</Label>
                              <Input
                                className="bg-background"
                                value={payExternalRef}
                                onChange={(e) =>
                                  setPayExternalRef(e.target.value)
                                }
                                placeholder="e.g. M-Pesa transaction ID"
                              />
                            </div>
                            <div className="space-y-2 md:col-span-2">
                              <Label>Notes (optional)</Label>
                              <Textarea
                                className="bg-background min-h-[72px]"
                                value={payNotes}
                                onChange={(e) => setPayNotes(e.target.value)}
                                placeholder="Any extra context for audit"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <Button
                                type="button"
                                disabled={cashierBilling.recordPaymentPending}
                                onClick={() => {
                                  const bal = Math.max(
                                    0,
                                    invoiceSummary.totalAmount -
                                      invoiceSummary.amountPaid,
                                  );
                                  if (!payReceipt.trim() || bal <= 0) return;
                                  void cashierBilling.onRecordPayment({
                                    amount: bal,
                                    paymentMode: payMode,
                                    receiptNumber: payReceipt.trim(),
                                    externalReference:
                                      payExternalRef.trim() || undefined,
                                    notes: payNotes.trim() || undefined,
                                  });
                                }}
                              >
                                {cashierBilling.recordPaymentPending
                                  ? "Recording…"
                                  : "Record payment & mark paid"}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm text-amber-700 dark:text-amber-400">
                            You need permission to record payments.
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  ) : null}

                  {cashierBilling && invoiceSummary.status === "PAID" ? (
                    <p className="text-center text-sm font-medium text-green-700 dark:text-green-400">
                      Invoice fully paid — no further collection needed.
                    </p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-sm text-muted-foreground">
                  {isReceptionStage
                    ? "Reception can work on Reception and Cashier stages only."
                    : "All visible stages are editable."}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (editableStep) {
                        setActiveDepartmentCode(editableStep.departmentCode);
                      }
                      form.reset(defaultValues);
                    }}
                  >
                    Reset
                  </Button>
                  <Button type="submit">Save</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
