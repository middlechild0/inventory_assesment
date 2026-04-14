"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@visyx/ui/button";
import { Calendar } from "@visyx/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Checkbox } from "@visyx/ui/checkbox";
import { cn } from "@visyx/ui/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@visyx/ui/dialog";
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
import { format } from "date-fns";
import { CalendarDays, Loader2 } from "lucide-react";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { SimpleRichTextEditor } from "@/components/rich-text";
import { trpc } from "@/trpc/client";
import { CashierBillingSection } from "./components/CashierBillingSection";
import { NoStepPermissionCard } from "./components/NoStepPermissionCard";
import { StageChargesCard } from "./components/StageChargesCard";
import { StepNavigation } from "./components/StepNavigation";
import type {
  CashierBillingActions,
  ClinicalTemplateDefinition,
  ClinicalTemplateField,
  ClinicalTemplateSchema,
  ClinicalTemplateStep,
  InvoiceSummary,
} from "./components/types";

export type {
  CashierBillingActions,
  ClinicalTemplateDefinition,
  ClinicalTemplateField,
  ClinicalTemplateSchema,
  ClinicalTemplateStep,
} from "./components/types";

type ClinicalFormRendererProps = {
  steps: ClinicalTemplateStep[];
  currentStepIndex: number;
  /** When true, shows saved clinical data only (no billing, no save). */
  readOnly?: boolean;
  allowedDepartmentCodes?: string[];
  savedDepartmentCodes?: Set<string>;
  invoiceSummary?: InvoiceSummary;
  cashierBilling?: CashierBillingActions;
  insuranceProviderOptions?: { id: number; name: string }[];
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
  initialDataByDepartmentCode?: Record<
    string,
    Record<string, unknown> | undefined
  >;
  patientId?: string;
  branchId?: number;
  onSave?: (payload: {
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

/** Convert stored HTML (richtext) to readable plain text for dialogs — never render HTML. */
function htmlStringToPlainText(html: string): string {
  const trimmed = html.trim();
  if (!trimmed) return "";
  if (typeof document !== "undefined") {
    const doc = new DOMParser().parseFromString(trimmed, "text/html");
    const text = doc.body?.textContent ?? "";
    return text.replace(/\s+/g, " ").trim();
  }
  return trimmed
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stringLooksLikeHtml(s: string): boolean {
  return /<[a-z][\s\S]*>/i.test(s.trim());
}

function humanizeClinicalFieldKey(key: string): string {
  const spaced = key.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
  if (!spaced.length) return key;
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function clinicalValueToPlainText(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") {
    const t = value.trim();
    if (!t) return "—";
    if (stringLooksLikeHtml(t)) return htmlStringToPlainText(t) || "—";
    return t;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value
      .map((item) => clinicalValueToPlainText(item, depth + 1))
      .join(", ");
  }
  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "—";
    if (depth >= 4) {
      try {
        return JSON.stringify(value);
      } catch {
        return "[object]";
      }
    }
    return entries
      .map(
        ([k, v]) =>
          `${humanizeClinicalFieldKey(k)}: ${clinicalValueToPlainText(v, depth + 1)}`,
      )
      .join("\n");
  }
  return String(value);
}

function VisitHistorySubmissionDataPlain({ data }: { data: unknown }) {
  if (data === null || data === undefined) {
    return <p className="text-sm text-muted-foreground">—</p>;
  }
  if (typeof data !== "object" || Array.isArray(data)) {
    return (
      <p className="whitespace-pre-wrap text-sm text-foreground">
        {clinicalValueToPlainText(data)}
      </p>
    );
  }
  const entries = Object.entries(data as Record<string, unknown>).filter(
    ([, v]) => v !== undefined,
  );
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">—</p>;
  }
  return (
    <dl className="space-y-2 text-sm">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt className="font-medium text-foreground">
            {humanizeClinicalFieldKey(key)}
          </dt>
          <dd className="whitespace-pre-wrap text-muted-foreground">
            {clinicalValueToPlainText(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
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

function ReadonlyClinicalFieldValue({
  field,
  raw,
}: {
  field: ClinicalTemplateField;
  raw: unknown;
}) {
  if (field.type === "checkbox") {
    if (raw === true) return <span>Yes</span>;
    if (raw === false) return <span>No</span>;
    return <span className="text-muted-foreground">—</span>;
  }
  if (raw === undefined || raw === null || raw === "") {
    return <span className="text-muted-foreground">—</span>;
  }
  if (field.type === "richtext" || field.type === "textarea") {
    const html = String(raw);
    if (!html.trim()) {
      return <span className="text-muted-foreground">—</span>;
    }
    return (
      <div
        className="prose prose-sm dark:prose-invert max-w-none rounded-md border bg-muted/30 p-3"
        // Clinical HTML is authored by staff; display only.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  }
  return <span className="whitespace-pre-wrap">{String(raw)}</span>;
}

export function ClinicalFormRenderer({
  steps,
  currentStepIndex,
  readOnly = false,
  allowedDepartmentCodes,
  savedDepartmentCodes,
  invoiceSummary,
  stepChargeTotals,
  existingManualChargeByDepartmentCode,
  initialDataByDepartmentCode,
  patientId,
  branchId,
  onSave,
  cashierBilling,
  insuranceProviderOptions,
}: ClinicalFormRendererProps) {
  const SHARED_CLINICAL_FORM_CODES = new Set([
    "TRIAGE",
    "OPTICIAN",
    "TECHNICIAN",
  ]);
  const currentDepartmentCode = steps[currentStepIndex]?.departmentCode ?? "";
  const allowedDepartmentCodeSet = React.useMemo(
    () =>
      new Set(
        (allowedDepartmentCodes ?? []).filter((code): code is string =>
          Boolean(code),
        ),
      ),
    [allowedDepartmentCodes],
  );

  const visibleSteps = steps;

  const [activeDepartmentCode, setActiveDepartmentCode] =
    React.useState<string>(() => {
      const matchingCurrent = visibleSteps.find(
        (step) => step.departmentCode === currentDepartmentCode,
      );
      return (
        matchingCurrent?.departmentCode ?? visibleSteps[0]?.departmentCode ?? ""
      );
    });
  const [chargeFee, setChargeFee] = React.useState(false);
  const [chargeServiceName, setChargeServiceName] = React.useState("");
  const [chargeAmount, setChargeAmount] = React.useState("");
  const [chargeQuantity, setChargeQuantity] = React.useState("1");
  const [chargeNote, setChargeNote] = React.useState("");
  const [historyDialogOpen, setHistoryDialogOpen] = React.useState(false);
  const [selectedHistoryVisitId, setSelectedHistoryVisitId] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (!visibleSteps.length) {
      setActiveDepartmentCode("");
      return;
    }
    const hasActive = visibleSteps.some(
      (s) => s.departmentCode === activeDepartmentCode,
    );
    if (!hasActive) {
      const matchingCurrent = visibleSteps.find(
        (step) => step.departmentCode === currentDepartmentCode,
      );
      setActiveDepartmentCode(
        matchingCurrent?.departmentCode ?? visibleSteps[0]!.departmentCode,
      );
    }
  }, [activeDepartmentCode, currentDepartmentCode, visibleSteps]);

  const editableStep =
    visibleSteps.find((s) => s.departmentCode === activeDepartmentCode) ?? null;
  const canEditActiveStep =
    allowedDepartmentCodeSet.size === 0 ||
    (editableStep
      ? allowedDepartmentCodeSet.has(editableStep.departmentCode)
      : false);
  const existingChargeForActiveStep =
    existingManualChargeByDepartmentCode?.[editableStep?.departmentCode ?? ""];
  const triageTemplate = React.useMemo(
    () => steps.find((s) => s.departmentCode === "TRIAGE")?.template ?? null,
    [steps],
  );
  const effectiveTemplate = React.useMemo(() => {
    if (!editableStep) return null;
    if (
      SHARED_CLINICAL_FORM_CODES.has(editableStep.departmentCode) &&
      triageTemplate
    ) {
      return triageTemplate;
    }
    return editableStep.template;
  }, [editableStep, triageTemplate]);

  const editableTemplateSchema = React.useMemo(
    () => coerceTemplateSchema(effectiveTemplate) ?? getFallbackSchema(),
    [effectiveTemplate],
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
  const { isSubmitting } = form.formState;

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

  const activeStepIndex = visibleSteps.findIndex(
    (s) => s.departmentCode === activeDepartmentCode,
  );
  const priorWorkflowStepsSaved =
    activeStepIndex === -1
      ? false
      : activeStepIndex === 0
        ? true
        : visibleSteps
            .slice(0, activeStepIndex)
            .every((s) => savedDepartmentCodes?.has(s.departmentCode) ?? false);

  const handleSave = form.handleSubmit(async (values) => {
    if (!onSave) return;
    if (!editableStep) return;
    if (!priorWorkflowStepsSaved) return;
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
  const isCompactEyeForm = new Set([
    "DOCTOR",
    "TRIAGE",
    "TECHNICIAN",
    "OPTICIAN",
  ]).has(currentEditableDepartmentCode ?? "");
  const completedCount = (steps ?? []).filter((s) =>
    savedDepartmentCodes?.has(s.departmentCode),
  ).length;
  const visitHistoryQuery = trpc.patients.getVisitHistory.useQuery(
    {
      patientId: patientId ?? "",
      branchId,
      limit: 20,
      activeOnly: false,
    },
    {
      enabled: isCompactEyeForm && Boolean(patientId),
    },
  );
  const selectedHistoryVisit =
    visitHistoryQuery.data?.find(
      (visit) => visit.id === selectedHistoryVisitId,
    ) ?? null;
  const visitHistoryDetailsQuery =
    trpc.clinical.getVisitHistoryDetails.useQuery(
      { visitId: selectedHistoryVisitId ?? "" },
      {
        enabled: historyDialogOpen && Boolean(selectedHistoryVisitId),
      },
    );

  const readOnlyExisting =
    editableStep && activeDepartmentCode
      ? initialDataByDepartmentCode?.[activeDepartmentCode]
      : undefined;

  if (readOnly) {
    return (
      <div className="space-y-4">
        {visibleSteps.length === 0 ? (
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              No workflow steps for this visit.
            </CardContent>
          </Card>
        ) : null}

        <StepNavigation
          steps={visibleSteps}
          currentDepartmentCode={currentDepartmentCode}
          activeDepartmentCode={activeDepartmentCode}
          savedDepartmentCodes={savedDepartmentCodes}
          onSelectStep={setActiveDepartmentCode}
        />

        <Card>
          <CardContent className="py-3 text-sm text-muted-foreground">
            Read-only: clinical data recorded for this visit. Switch steps above
            to review each department.
          </CardContent>
        </Card>

        {editableStep ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {activeDepartmentCode}
                {savedDepartmentCodes?.has(activeDepartmentCode) ? (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    (saved)
                  </span>
                ) : (
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    (no submission)
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {editableTemplateSchema.fields.map((field) => {
                const raw = readOnlyExisting?.[field.key];
                return (
                  <div key={field.key} className="space-y-2">
                    <Label className="text-muted-foreground">
                      {field.label}
                    </Label>
                    <div className="text-sm">
                      <ReadonlyClinicalFieldValue field={field} raw={raw} />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {visibleSteps.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No visible steps for the current access rules.
          </CardContent>
        </Card>
      ) : null}

      <StepNavigation
        steps={visibleSteps}
        currentDepartmentCode={currentDepartmentCode}
        activeDepartmentCode={activeDepartmentCode}
        savedDepartmentCodes={savedDepartmentCodes}
        onSelectStep={setActiveDepartmentCode}
      />
      <Card>
        <CardContent className="py-3 text-sm text-muted-foreground">
          Workflow progress: {completedCount}/{steps.length} steps saved.
        </CardContent>
      </Card>

      {editableStep && !canEditActiveStep ? (
        <NoStepPermissionCard departmentCode={editableStep.departmentCode} />
      ) : null}

      {editableStep && canEditActiveStep ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Editing: {currentEditableDepartmentCode}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleSave} className="space-y-6">
              {isCompactEyeForm ? (
                <div className="space-y-6">
                  <div className="space-y-3">
                    <Label className="text-base">1. Visual Acuity</Label>
                    <div className="grid gap-3 md:grid-cols-3">
                      {[
                        {
                          key: "vaRightCorrectedDistance",
                          label: "Right Eye (OD)",
                        },
                        {
                          key: "vaLeftCorrectedDistance",
                          label: "Left Eye (OS)",
                        },
                        { key: "iopMmhg", label: "Both Eyes (OU)" },
                      ].map((item) => (
                        <div key={item.key} className="space-y-2">
                          <Label htmlFor={item.key}>{item.label}</Label>
                          <Controller
                            name={item.key}
                            control={form.control}
                            render={({ field: rhfField }) => (
                              <Input
                                id={item.key}
                                className="bg-background"
                                value={
                                  typeof rhfField.value === "string"
                                    ? rhfField.value
                                    : ""
                                }
                                onChange={(e) =>
                                  rhfField.onChange(e.target.value)
                                }
                              />
                            )}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <Controller
                    name="chiefComplaint"
                    control={form.control}
                    render={({ field: rhfField }) => (
                      <SimpleRichTextEditor
                        id="chiefComplaint"
                        label="2. Chief Complaint"
                        value={
                          typeof rhfField.value === "string"
                            ? rhfField.value
                            : ""
                        }
                        onChange={rhfField.onChange}
                        placeholder="Primary reason for the patient's visit"
                      />
                    )}
                  />

                  <div className="space-y-2">
                    <Label className="text-base">3. History</Label>
                    {visitHistoryQuery.isLoading ? (
                      <div className="h-40 animate-pulse rounded-md bg-muted" />
                    ) : !visitHistoryQuery.data?.length ? (
                      <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
                        No previous visits found.
                      </div>
                    ) : (
                      <div className="max-h-56 space-y-2 overflow-y-auto rounded-md border p-2">
                        {visitHistoryQuery.data.map((visit) => (
                          <button
                            key={visit.id}
                            type="button"
                            className="w-full rounded-md border p-3 text-left text-sm transition-colors hover:bg-muted/50"
                            onClick={() => {
                              setSelectedHistoryVisitId(visit.id);
                              setHistoryDialogOpen(true);
                            }}
                          >
                            <p className="font-medium">
                              Ticket #{visit.ticketNumber} ·{" "}
                              {visit.visitType.name}
                            </p>
                            <p className="text-muted-foreground">
                              {visit.department.name} · {visit.status} ·{" "}
                              {format(new Date(visit.registeredAt), "PPp")}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}

                    <Dialog
                      open={historyDialogOpen}
                      onOpenChange={setHistoryDialogOpen}
                    >
                      <DialogContent className="max-w-3xl">
                        <DialogHeader>
                          <DialogTitle>Visit History Details</DialogTitle>
                          <DialogDescription>
                            Selected visit information.
                          </DialogDescription>
                        </DialogHeader>
                        {!selectedHistoryVisit ? (
                          <p className="text-sm text-muted-foreground">
                            Select a visit from the history list to view
                            details.
                          </p>
                        ) : visitHistoryDetailsQuery.isLoading ? (
                          <div className="h-40 animate-pulse rounded-md bg-muted" />
                        ) : !visitHistoryDetailsQuery.data ? (
                          <p className="text-sm text-muted-foreground">
                            No detailed clinical data found for this visit.
                          </p>
                        ) : (
                          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
                            <div className="space-y-2 rounded-md border p-4 text-sm">
                              <p>
                                <span className="font-medium">Ticket:</span> #
                                {
                                  visitHistoryDetailsQuery.data.visit
                                    .ticketNumber
                                }
                              </p>
                              <p>
                                <span className="font-medium">Patient:</span>{" "}
                                {
                                  visitHistoryDetailsQuery.data.visit
                                    .patientName
                                }{" "}
                                (
                                {
                                  visitHistoryDetailsQuery.data.visit
                                    .patientNumber
                                }
                                )
                              </p>
                              <p>
                                <span className="font-medium">Visit type:</span>{" "}
                                {
                                  visitHistoryDetailsQuery.data.visit
                                    .visitTypeName
                                }
                              </p>
                              <p>
                                <span className="font-medium">Department:</span>{" "}
                                {
                                  visitHistoryDetailsQuery.data.visit
                                    .departmentName
                                }
                              </p>
                              <p>
                                <span className="font-medium">Status:</span>{" "}
                                {visitHistoryDetailsQuery.data.visit.status}
                              </p>
                              <p>
                                <span className="font-medium">Started:</span>{" "}
                                {visitHistoryDetailsQuery.data.visit
                                  .registeredAt
                                  ? format(
                                      new Date(
                                        visitHistoryDetailsQuery.data.visit
                                          .registeredAt,
                                      ),
                                      "PPp",
                                    )
                                  : "—"}
                              </p>
                            </div>

                            <div className="space-y-3">
                              <p className="font-medium text-sm">
                                Collected clinical information
                              </p>
                              {!visitHistoryDetailsQuery.data.submissions
                                .length ? (
                                <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                                  No submissions captured for this visit yet.
                                </p>
                              ) : (
                                visitHistoryDetailsQuery.data.submissions.map(
                                  (submission) => (
                                    <div
                                      key={submission.id}
                                      className="space-y-2 rounded-md border p-3"
                                    >
                                      <div className="text-sm">
                                        <p className="font-medium">
                                          {submission.departmentCode}
                                          {submission.templateName
                                            ? ` · ${submission.templateName}`
                                            : ""}
                                        </p>
                                        <p className="text-muted-foreground">
                                          Updated{" "}
                                          {format(
                                            new Date(submission.updatedAt),
                                            "PPp",
                                          )}
                                          {submission.submittedByName
                                            ? ` by ${submission.submittedByName}`
                                            : ""}
                                        </p>
                                      </div>
                                      <div className="rounded-md border bg-muted/30 p-3">
                                        <VisitHistorySubmissionDataPlain
                                          data={submission.data}
                                        />
                                      </div>
                                    </div>
                                  ),
                                )
                              )}
                            </div>
                          </div>
                        )}
                      </DialogContent>
                    </Dialog>
                  </div>

                  <Controller
                    name="externalExam"
                    control={form.control}
                    render={({ field: rhfField }) => (
                      <SimpleRichTextEditor
                        id="externalExam"
                        label="4. Examination"
                        value={
                          typeof rhfField.value === "string"
                            ? rhfField.value
                            : ""
                        }
                        onChange={rhfField.onChange}
                        placeholder="External eye exam, slit-lamp findings, pressure tests"
                      />
                    )}
                  />

                  <div className="space-y-3">
                    <Label className="text-base">5. Prescription</Label>
                    <div className="grid grid-cols-5 gap-2 text-sm font-medium text-muted-foreground">
                      <p>Eye</p>
                      <p>SPH</p>
                      <p>CYL</p>
                      <p>AXIS</p>
                      <p>ADD</p>
                    </div>
                    {[
                      {
                        eye: "R. Eye (OD)",
                        sph: "rxRightSph",
                        cyl: "rxRightCyl",
                        axis: "rxRightAxis",
                        add: "rxRightAdd",
                      },
                      {
                        eye: "L. Eye (OS)",
                        sph: "rxLeftSph",
                        cyl: "rxLeftCyl",
                        axis: "rxLeftAxis",
                        add: "rxLeftAdd",
                      },
                    ].map((row) => (
                      <div key={row.eye} className="grid grid-cols-5 gap-2">
                        <div className="flex items-center text-sm font-medium">
                          {row.eye}
                        </div>
                        {[row.sph, row.cyl, row.axis, row.add].map((key) => (
                          <Controller
                            key={key}
                            name={key}
                            control={form.control}
                            render={({ field: rhfField }) => (
                              <Input
                                className="bg-background"
                                value={
                                  typeof rhfField.value === "string"
                                    ? rhfField.value
                                    : ""
                                }
                                onChange={(e) =>
                                  rhfField.onChange(e.target.value)
                                }
                              />
                            )}
                          />
                        ))}
                      </div>
                    ))}
                  </div>

                  <Controller
                    name="diagnosisBothEyes"
                    control={form.control}
                    render={({ field: rhfField }) => (
                      <div className="space-y-2">
                        <Label className="text-base">6. Diagnosis</Label>
                        <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                          <Checkbox
                            id="diagnosisBothEyes"
                            checked={rhfField.value === true}
                            onCheckedChange={(v) =>
                              rhfField.onChange(v === true)
                            }
                          />
                          <Label
                            htmlFor="diagnosisBothEyes"
                            className="cursor-pointer"
                          >
                            Diagnosis applies to both eyes
                          </Label>
                        </div>
                      </div>
                    )}
                  />

                  <Controller
                    name="commentsAdvice"
                    control={form.control}
                    render={({ field: rhfField }) => (
                      <SimpleRichTextEditor
                        id="commentsAdvice"
                        label="7. Doctor's Notes"
                        value={
                          typeof rhfField.value === "string"
                            ? rhfField.value
                            : ""
                        }
                        onChange={rhfField.onChange}
                        placeholder="Recommendations, follow-up instruction, or lens type advice"
                      />
                    )}
                  />
                </div>
              ) : (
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

                    if (
                      field.type === "richtext" ||
                      field.type === "textarea"
                    ) {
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
                              onChange={(e) =>
                                rhfField.onChange(e.target.value)
                              }
                            />
                          )}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              <StageChargesCard
                isInvoiceSettled={isInvoiceSettled}
                isActiveStepSaved={isActiveStepSaved}
                activeStepChargeTotal={activeStepChargeTotal}
                chargeFee={chargeFee}
                chargeServiceName={chargeServiceName}
                chargeAmount={chargeAmount}
                chargeQuantity={chargeQuantity}
                chargeNote={chargeNote}
                onChargeFeeChange={setChargeFee}
                onChargeServiceNameChange={setChargeServiceName}
                onChargeAmountChange={(value) =>
                  setChargeAmount(value.replace(/\D/g, ""))
                }
                onChargeQuantityChange={(value) =>
                  setChargeQuantity(value.replace(/\D/g, ""))
                }
                onChargeNoteChange={setChargeNote}
              />

              {currentEditableDepartmentCode === "CASHIER" && invoiceSummary ? (
                <CashierBillingSection
                  invoiceSummary={invoiceSummary}
                  cashierBilling={cashierBilling}
                  insuranceProviderOptions={insuranceProviderOptions}
                />
              ) : null}

              {!priorWorkflowStepsSaved ? (
                <p className="text-sm text-amber-700 dark:text-amber-400">
                  Complete and save each earlier workflow step before saving
                  this one.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-sm text-muted-foreground">
                  {priorWorkflowStepsSaved
                    ? "All visible stages are editable."
                    : "Earlier steps must be saved first."}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => {
                      if (editableStep) {
                        setActiveDepartmentCode(editableStep.departmentCode);
                      }
                      form.reset(defaultValues);
                    }}
                  >
                    Reset
                  </Button>
                  <Button
                    type="submit"
                    disabled={!priorWorkflowStepsSaved || isSubmitting}
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2
                          className="mr-2 size-4 animate-spin"
                          aria-hidden
                        />
                        Saving…
                      </>
                    ) : (
                      "Save"
                    )}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
