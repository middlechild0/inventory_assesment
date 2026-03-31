"use client";

import { Alert, AlertDescription, AlertTitle } from "@visyx/ui/alert";
import { Loader2 } from "lucide-react";
import { use } from "react";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { trpc } from "@/trpc/client";
import { useMemo } from "react";
import { toast } from "sonner";
import { VisitPatientBanner } from "../../../../clinical/_components/visit-patient-banner";
import { ClinicalFormRenderer } from "@/components/clinical/ClinicalFormRenderer";

export default function ClinicalVisitPage({
  params,
}: {
  params: Promise<{ id: string; visitId: string }>;
}) {
  const { id: patientId, visitId } = use(params);
  const { activeBranchId: branchId } = useBranch();

  const utils = trpc.useUtils();

  const modelQuery = trpc.clinical.getVisitClinicalModel.useQuery(
    { visitId },
    { enabled: Boolean(branchId) && Boolean(visitId) },
  );

  const patientQuery = trpc.patients.get.useQuery(
    { id: patientId },
    { enabled: Boolean(branchId) && Boolean(patientId) },
  );

  const currentDepartmentCode =
    modelQuery.data?.visit.currentDepartmentCode ?? "";

  const submissionQuery = trpc.clinical.getSubmission.useQuery(
    {
      visitId,
      departmentCode: currentDepartmentCode,
    },
    {
      enabled:
        Boolean(branchId) &&
        Boolean(visitId) &&
        Boolean(currentDepartmentCode) &&
        Boolean(modelQuery.data),
    },
  );

  const saveSubmissionMut = trpc.clinical.saveSubmission.useMutation({
    onSuccess: async (_data, variables) => {
      void utils.clinical.getSubmission.invalidate({
        visitId: variables.visitId,
        departmentCode: variables.departmentCode,
      });
      void utils.clinical.getVisitClinicalModel.invalidate({ visitId });
      toast.success("Clinical step saved");
    },
  });

  const initialDataByDepartmentCode = useMemo(() => {
    const payload: Record<string, Record<string, unknown>> = {};
    if (!submissionQuery.data) return payload;
    const dept = submissionQuery.data.departmentCode;
    payload[dept] = (submissionQuery.data.data ?? {}) as Record<
      string,
      unknown
    >;
    return payload;
  }, [submissionQuery.data]);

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

  const model = modelQuery.data;
  const steps = model.steps.map((s) => ({
    departmentCode: s.departmentCode,
    template: s.template
      ? ({ schema: s.template.schema, name: s.template.name } as any)
      : null,
  }));

  const currentStepIndex =
    model.currentStepIndex >= 0 ? model.currentStepIndex : 0;

  // Build initial values for the editable step from the API submission (if any).
  // Read-only steps will show "—" until we wire full step submission fetching.
  const initialByDept = initialDataByDepartmentCode;

  return (
    <RouteGuard required="clinical:create_consultation">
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
          initialDataByDepartmentCode={initialByDept}
          onSave={async ({ departmentCode, data }) => {
            await saveSubmissionMut.mutateAsync({
              visitId,
              departmentCode,
              data,
            });
          }}
        />
      </div>
    </RouteGuard>
  );
}

