"use client";

import { Button } from "@visyx/ui/button";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { use, useMemo } from "react";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { VisitPatientBanner } from "@/app/(dashboard)/dashboard/clinical/_components/visit-patient-banner";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { ClinicalFormRenderer } from "@/components/clinical/ClinicalFormRenderer";
import { trpc } from "@/trpc/client";

export default function VisitClinicalReviewPage({
  params,
}: {
  params: Promise<{ id: string; visitId: string }>;
}) {
  const { id: patientId, visitId } = use(params);
  const { activeBranchId: branchId } = useBranch();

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

  if (!branchId) {
    return (
      <p className="text-muted-foreground text-sm">
        Select a branch in the header to load this visit.
      </p>
    );
  }

  if (modelQuery.isLoading || patientQuery.isLoading) {
    return (
      <div className="flex h-[40vh] flex-col items-center justify-center gap-3">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground text-sm">Loading visit record…</p>
      </div>
    );
  }

  if (modelQuery.error) {
    return (
      <p className="text-destructive text-sm">{modelQuery.error.message}</p>
    );
  }

  if (!modelQuery.data) return null;

  if (patientQuery.error) {
    return (
      <p className="text-destructive text-sm">{patientQuery.error.message}</p>
    );
  }

  if (!patientQuery.data) {
    return <p className="text-destructive text-sm">Patient not found.</p>;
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

  return (
    <RouteGuard required={["clinical:view_consultations"]}>
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Visit record</h1>
            <p className="text-muted-foreground mt-1">
              Clinical data collected during this visit (read-only).
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link href={`/dashboard/patients/${patientId}`}>
              Back to patient
            </Link>
          </Button>
        </div>

        <VisitPatientBanner
          patientName={patientName}
          patientNumber={patient.patientNumber}
          ticketNumber={model.visit.ticketNumber ?? ""}
          registeredAt={model.visit.registeredAt ?? ""}
        />

        <ClinicalFormRenderer
          readOnly
          steps={steps}
          currentStepIndex={currentStepIndex}
          patientId={patientId}
          branchId={branchId}
          initialDataByDepartmentCode={initialDataByDepartmentCode}
          savedDepartmentCodes={savedDepartmentCodes}
        />
      </div>
    </RouteGuard>
  );
}
