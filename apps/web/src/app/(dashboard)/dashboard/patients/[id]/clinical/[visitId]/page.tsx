"use client";

import { Alert, AlertDescription, AlertTitle } from "@visyx/ui/alert";
import { Loader2 } from "lucide-react";
import { use, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { useAuth } from "@/app/auth/_hooks/use-auth";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { ClinicalFormRenderer } from "@/components/clinical/ClinicalFormRenderer";
import { trpc } from "@/trpc/client";
import { VisitPatientBanner } from "../../../../clinical/_components/visit-patient-banner";

export default function ClinicalVisitPage({
  params,
}: {
  params: Promise<{ id: string; visitId: string }>;
}) {
  const { id: patientId, visitId } = use(params);
  const { activeBranchId: branchId, branches } = useBranch();

  const utils = trpc.useUtils();
  const { hasPermission } = useAuth();

  const invalidateClinicalAndBilling = async () => {
    await Promise.all([
      utils.billing.getInvoiceForVisit.invalidate({ visitId }),
      utils.clinical.getVisitClinicalModel.invalidate({ visitId }),
    ]);
  };

  const modelQuery = trpc.clinical.getVisitClinicalModel.useQuery(
    { visitId },
    { enabled: Boolean(branchId) && Boolean(visitId) },
  );

  const patientQuery = trpc.patients.get.useQuery(
    { id: patientId },
    { enabled: Boolean(branchId) && Boolean(patientId) },
  );

  const submissionsQuery = trpc.clinical.getVisitSubmissions.useQuery(
    { visitId },
    {
      enabled:
        Boolean(branchId) && Boolean(visitId) && Boolean(modelQuery.data),
    },
  );
  const invoiceQuery = trpc.billing.getInvoiceForVisit.useQuery(
    { visitId },
    { enabled: Boolean(branchId) && Boolean(visitId) },
  );

  const insuranceProvidersForClaimsQuery =
    trpc.insuranceClaims.listProviderOptions.useQuery(undefined, {
      enabled:
        Boolean(branchId) &&
        (hasPermission("billing:view_insurance_claims") ||
          hasPermission("billing:record_payment")),
    });

  const saveSubmissionMut = trpc.clinical.saveSubmission.useMutation({
    onSuccess: async (_data, variables) => {
      await Promise.all([
        utils.clinical.getSubmission.invalidate({
          visitId: variables.visitId,
          departmentCode: variables.departmentCode,
        }),
        utils.clinical.getVisitSubmissions.invalidate({
          visitId: variables.visitId,
        }),
        invalidateClinicalAndBilling(),
      ]);
      toast.success("Clinical step saved");
    },
  });
  const addManualLineItemMut = trpc.billing.addManualLineItem.useMutation({
    onSuccess: async () => {
      await invalidateClinicalAndBilling();
      toast.success("Charge added to invoice");
    },
  });
  const updateManualLineItemMut = trpc.billing.updateManualLineItem.useMutation(
    {
      onSuccess: async () => {
        await invalidateClinicalAndBilling();
        toast.success("Charge updated");
      },
    },
  );
  const issueInvoiceMut = trpc.billing.issueInvoice.useMutation({
    onSuccess: async () => {
      await invalidateClinicalAndBilling();
      toast.success("Invoice closed — ready for payment");
    },
  });
  const recordPaymentMut = trpc.billing.recordPayment.useMutation({
    onSuccess: async () => {
      await invalidateClinicalAndBilling();
      toast.success("Payment recorded");
    },
  });
  const debugCanEditClinical =
    hasPermission("clinical:create_consultation") ||
    (hasPermission("billing:add_line_item") &&
      hasPermission("clinical:view_consultations"));
  const debugCanViewClinical = hasPermission("clinical:view_consultations");
  const debugCanRecordPayment = hasPermission("billing:record_payment");
  const debugCanEditInvoice = hasPermission("billing:edit_invoice");
  const debugCanEditPatient = hasPermission("patients:edit");
  const debugCurrentDepartmentCode =
    modelQuery.data?.visit.currentDepartmentCode ?? "";
  const debugWorkflowDepartmentCodes =
    modelQuery.data?.steps.map((s) => s.departmentCode) ?? [];
  const debugClinicalDepartmentCodes = debugWorkflowDepartmentCodes.filter(
    (code) => code !== "RECEPTION" && code !== "CASHIER",
  );
  const debugCanAccessCashierStep =
    debugCanRecordPayment || debugCanEditInvoice;
  const debugAllowedDepartmentCodes = Array.from(
    new Set([
      ...(debugCanEditClinical ? debugClinicalDepartmentCodes : []),
      ...(debugCanEditPatient ? ["RECEPTION"] : []),
      ...(debugCanAccessCashierStep ? ["CASHIER"] : []),
    ]),
  );

  useEffect(() => {
    // Debug visibility and route-access permission checks for this page.
    console.groupCollapsed(
      `[ClinicalPermissionDebug] visit=${visitId} patient=${patientId}`,
    );
    console.log("RouteGuard required permissions (any):", [
      "clinical:create_consultation",
      "billing:record_payment",
      "billing:edit_invoice",
      "patients:edit",
    ]);
    console.table({
      "clinical:create_consultation": debugCanEditClinical,
      "clinical:view_consultations": debugCanViewClinical,
      "billing:record_payment": debugCanRecordPayment,
      "billing:edit_invoice": debugCanEditInvoice,
      "patients:edit": debugCanEditPatient,
      currentDepartmentCode: debugCurrentDepartmentCode,
      workflowDepartmentCodes: debugWorkflowDepartmentCodes.join(", "),
      canAccessCashierStep: debugCanAccessCashierStep,
      allowedDepartmentCodes: debugAllowedDepartmentCodes.join(", "),
    });
    console.groupEnd();
  }, [
    debugAllowedDepartmentCodes,
    debugCanAccessCashierStep,
    debugCanEditClinical,
    debugCanEditInvoice,
    debugCanEditPatient,
    debugCanRecordPayment,
    debugCanViewClinical,
    debugWorkflowDepartmentCodes,
    debugCurrentDepartmentCode,
    patientId,
    visitId,
  ]);
  const advanceWorkflowMut = trpc.queue.advanceWorkflow.useMutation({
    onSuccess: async (result) => {
      await Promise.all([
        invalidateClinicalAndBilling(),
        utils.queue.getGlobalOverview.invalidate(),
        utils.queue.getDepartmentPool.invalidate(),
      ]);
      toast.success(
        result.completed
          ? "Step saved. Visit workflow completed."
          : "Step saved. Moved to next workflow stage.",
      );
    },
  });
  const clinicalSavePending =
    saveSubmissionMut.isPending ||
    addManualLineItemMut.isPending ||
    updateManualLineItemMut.isPending ||
    advanceWorkflowMut.isPending;

  const initialDataByDepartmentCode = useMemo(() => {
    const payload: Record<string, Record<string, unknown>> = {};
    for (const row of submissionsQuery.data ?? []) {
      payload[row.departmentCode] = (row.data ?? {}) as Record<string, unknown>;
    }
    return payload;
  }, [submissionsQuery.data]);
  const savedDepartmentCodes = useMemo(
    () => new Set((submissionsQuery.data ?? []).map((s) => s.departmentCode)),
    [submissionsQuery.data],
  );
  const stepChargeTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const line of invoiceQuery.data?.lineItems ?? []) {
      const code = line.departmentSourceCode ?? "UNKNOWN";
      totals[code] = (totals[code] ?? 0) + (line.total ?? 0);
    }
    return totals;
  }, [invoiceQuery.data?.lineItems]);
  const existingManualChargeByDepartmentCode = useMemo(() => {
    const out: Record<
      string,
      {
        lineItemId: number;
        serviceName: string;
        amount: number;
        quantity: number;
        note?: string;
      }
    > = {};
    for (const line of invoiceQuery.data?.lineItems ?? []) {
      if (!line.isManual || !line.departmentSourceCode) continue;
      const note = line.chargeNote ?? undefined;
      out[line.departmentSourceCode] = {
        lineItemId: line.id,
        serviceName: line.billableItemName,
        amount: line.unitPrice,
        quantity: line.quantity,
        note,
      };
    }
    return out;
  }, [invoiceQuery.data?.lineItems]);

  // Simple guard: clinical capture is workflow/permission scoped to a branch.
  if (!branchId) {
    return (
      <Alert className="max-w-lg">
        <AlertTitle>Select a branch</AlertTitle>
        <AlertDescription>
          Choose a branch in the header to load this visit and patient context.
        </AlertDescription>
      </Alert>
    );
  }

  if (modelQuery.isLoading || patientQuery.isLoading) {
    return (
      <div className="flex h-[40vh] flex-col items-center justify-center gap-3">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground text-sm">Loading clinical model…</p>
      </div>
    );
  }

  if (modelQuery.error) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Clinical capture not found</AlertTitle>
        <AlertDescription>{modelQuery.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (!modelQuery.data) return null;

  if (patientQuery.error) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Unable to load patient</AlertTitle>
        <AlertDescription>{patientQuery.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (!patientQuery.data) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Patient not found</AlertTitle>
        <AlertDescription>
          Could not load patient details for this clinical visit.
        </AlertDescription>
      </Alert>
    );
  }

  const patient = patientQuery.data;
  const patientName = `${patient.firstName} ${patient.lastName}`;
  const activeBranch = branches.find((b) => b.id === branchId);

  const model = modelQuery.data;
  const steps = model.steps.map((s) => ({
    departmentCode: s.departmentCode,
    template: s.template
      ? ({ schema: s.template.schema, name: s.template.name } as any)
      : null,
  }));

  const currentStepIndex =
    model.currentStepIndex >= 0 ? model.currentStepIndex : 0;
  const currentDepartmentCode = model.visit.currentDepartmentCode;

  const canEditClinicalAsDoctor = hasPermission("clinical:create_consultation");
  const canEditClinicalAsDepartmentStaff =
    hasPermission("billing:add_line_item") &&
    hasPermission("clinical:view_consultations");
  const canEditClinical =
    canEditClinicalAsDoctor || canEditClinicalAsDepartmentStaff;
  const canEditReceptionStep = hasPermission("patients:edit");
  const canAccessCashierStep =
    hasPermission("billing:record_payment") ||
    hasPermission("billing:edit_invoice");
  const workflowDepartmentCodes = model.steps.map((s) => s.departmentCode);
  const clinicalDepartmentCodes = workflowDepartmentCodes.filter(
    (code) => code !== "RECEPTION" && code !== "CASHIER",
  );
  const allowedDepartmentCodes = Array.from(
    new Set([
      ...(canEditClinical ? clinicalDepartmentCodes : []),
      ...(canEditReceptionStep ? ["RECEPTION"] : []),
      ...(canAccessCashierStep ? ["CASHIER"] : []),
    ]),
  );

  // Build initial values for the editable step from the API submission (if any).
  // Read-only steps will show "—" until we wire full step submission fetching.
  const initialByDept = initialDataByDepartmentCode;

  return (
    <RouteGuard
      required={[
        "clinical:create_consultation",
        "billing:add_line_item",
        "billing:record_payment",
        "billing:edit_invoice",
        "patients:edit",
      ]}
    >
      <div className="mx-auto max-w-4xl space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            Clinical capture
          </h1>
          <p className="text-muted-foreground mt-1">
            Workflow-locked multi-step capture for this visit.
          </p>
        </div>

        <VisitPatientBanner
          patientName={patientName}
          patientNumber={patient.patientNumber}
          ticketNumber={model.visit.ticketNumber ?? ""}
          registeredAt={model.visit.registeredAt ?? ""}
        />

        <ClinicalFormRenderer
          steps={steps}
          currentStepIndex={currentStepIndex}
          isSavingExternal={clinicalSavePending}
          patientId={patientId}
          branchId={branchId}
          initialDataByDepartmentCode={initialByDept}
          savedDepartmentCodes={savedDepartmentCodes}
          stepChargeTotals={stepChargeTotals}
          allowedDepartmentCodes={allowedDepartmentCodes}
          existingManualChargeByDepartmentCode={
            existingManualChargeByDepartmentCode
          }
          insuranceProviderOptions={insuranceProvidersForClaimsQuery.data ?? []}
          invoiceSummary={
            invoiceQuery.data
              ? {
                  invoiceId: invoiceQuery.data.invoice.id,
                  totalAmount: invoiceQuery.data.invoice.totalAmount,
                  amountPaid: invoiceQuery.data.invoice.amountPaid,
                  status: invoiceQuery.data.invoice.status,
                  lineItemsCount: invoiceQuery.data.lineItems.length,
                  ticketNumber: model.visit.ticketNumber ?? undefined,
                  patientLabel: `${patient.firstName} ${patient.lastName} · ${patient.patientNumber}`,
                  hospitalName: "VISYX Hospital",
                  branchName: activeBranch?.name,
                  lineItems: invoiceQuery.data.lineItems.map((li) => ({
                    description: li.billableItemName,
                    quantity: li.quantity,
                    unitPrice: li.unitPrice,
                    total: li.total,
                    departmentCode: li.departmentSourceCode,
                  })),
                  payments: invoiceQuery.data.payments.map((p) => ({
                    id: p.id,
                    amount: p.amount,
                    paymentMode: p.paymentMode,
                    receiptNumber: p.receiptNumber,
                    externalReference: p.externalReference,
                    notes: p.notes,
                    collectedAt: p.collectedAt,
                    collectorName: p.collectorName,
                    collectorRoleSnapshot: p.collectorRoleSnapshot,
                  })),
                }
              : undefined
          }
          cashierBilling={
            invoiceQuery.data
              ? {
                  invoiceId: invoiceQuery.data.invoice.id,
                  canIssueInvoice:
                    hasPermission("billing:edit_invoice") &&
                    invoiceQuery.data.invoice.status === "DRAFT",
                  canRecordPayment:
                    hasPermission("billing:record_payment") &&
                    invoiceQuery.data.invoice.status === "ISSUED" &&
                    Math.max(
                      0,
                      invoiceQuery.data.invoice.totalAmount -
                        invoiceQuery.data.invoice.amountPaid,
                    ) > 0,
                  issueInvoicePending: issueInvoiceMut.isPending,
                  recordPaymentPending: recordPaymentMut.isPending,
                  onIssueInvoice: async () => {
                    await issueInvoiceMut.mutateAsync({
                      invoiceId: invoiceQuery.data!.invoice.id,
                    });
                  },
                  onRecordPayment: async (input) => {
                    const result = await recordPaymentMut.mutateAsync({
                      invoiceId: invoiceQuery.data!.invoice.id,
                      amount: input.amount,
                      paymentMode: input.paymentMode,
                      externalReference: input.externalReference,
                      notes: input.notes,
                      insuranceProviderId: input.insuranceProviderId,
                      insuranceProviderSchemeId:
                        input.insuranceProviderSchemeId,
                    });
                    const payment = result.payment;
                    if (!payment) {
                      throw new Error("Payment was not recorded");
                    }
                    return {
                      receiptNumber: payment.receiptNumber,
                      paymentMode: payment.paymentMode,
                      externalReference: payment.externalReference,
                      notes: payment.notes,
                      collectedAt: payment.collectedAt,
                    };
                  },
                }
              : undefined
          }
          onSave={async ({
            departmentCode,
            data,
            charge,
            lineItemIdToUpdate,
          }) => {
            await saveSubmissionMut.mutateAsync({
              visitId,
              departmentCode,
              data,
            });
            if (charge) {
              if (lineItemIdToUpdate) {
                await updateManualLineItemMut.mutateAsync({
                  lineItemId: lineItemIdToUpdate,
                  departmentCode,
                  serviceName: charge.serviceName,
                  amount: charge.amount,
                  quantity: charge.quantity,
                  note: charge.note,
                });
              } else {
                await addManualLineItemMut.mutateAsync({
                  visitId,
                  departmentCode,
                  serviceName: charge.serviceName,
                  amount: charge.amount,
                  quantity: charge.quantity,
                  note: charge.note,
                });
              }
            }
            if (
              model.visit.status !== "DONE" &&
              departmentCode === currentDepartmentCode
            ) {
              await advanceWorkflowMut.mutateAsync({ visitId });
            }
          }}
        />
      </div>
    </RouteGuard>
  );
}
