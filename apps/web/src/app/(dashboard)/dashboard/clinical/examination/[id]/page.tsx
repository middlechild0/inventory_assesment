"use client";

import { Alert, AlertDescription, AlertTitle } from "@visyx/ui/alert";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { use, useEffect, useRef } from "react";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { trpc } from "@/trpc/client";

export default function ClinicalExaminationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: visitId } = use(params);
  const { activeBranchId: branchId } = useBranch();
  const router = useRouter();

  const visitQuery = trpc.queue.getVisitContext.useQuery(
    { visitId },
    { enabled: !!branchId },
  );
  const visitPatientId =
    (visitQuery.data as { patientId?: string } | undefined)?.patientId ?? "";

  const patientQuery = trpc.patients.get.useQuery(
    { id: visitPatientId },
    { enabled: !!visitPatientId },
  );

  return (
    <RouteGuard required="clinical:create_consultation">
      <ClinicalExaminationBody
        visitId={visitId}
        branchId={branchId}
        router={router}
        visitQuery={visitQuery}
        patientQuery={patientQuery}
      />
    </RouteGuard>
  );
}

function ClinicalExaminationBody({
  visitId,
  branchId,
  router,
  visitQuery,
  patientQuery,
}: {
  visitId: string;
  branchId: number | null;
  router: ReturnType<typeof useRouter>;
  visitQuery: ReturnType<typeof trpc.queue.getVisitContext.useQuery>;
  patientQuery: ReturnType<typeof trpc.patients.get.useQuery>;
}) {
  const didRedirectRef = useRef(false);
  const visitPatientId =
    (visitQuery.data as { patientId?: string } | undefined)?.patientId ?? "";

  // Redirect effect must be declared before any early returns.
  useEffect(() => {
    if (didRedirectRef.current) return;
    if (!branchId) return;
    if (!visitPatientId) return;

    didRedirectRef.current = true;
    router.replace(`/dashboard/patients/${visitPatientId}/clinical/${visitId}`);
  }, [branchId, router, visitId, visitPatientId]);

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

  if (visitQuery.isLoading || (visitQuery.data && patientQuery.isLoading)) {
    return (
      <div className="flex h-[40vh] flex-col items-center justify-center gap-3">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground text-sm">Loading visit…</p>
      </div>
    );
  }

  if (visitQuery.error) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Visit not found</AlertTitle>
        <AlertDescription>{visitQuery.error.message}</AlertDescription>
      </Alert>
    );
  }

  if (!visitQuery.data) {
    return null;
  }

  if (patientQuery.error) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Unable to load patient</AlertTitle>
        <AlertDescription>{patientQuery.error.message}</AlertDescription>
      </Alert>
    );
  }

  const patient = patientQuery.data;
  if (!patient) {
    return (
      <Alert variant="destructive" className="max-w-xl">
        <AlertTitle>Patient not found</AlertTitle>
        <AlertDescription>
          Could not load patient details for this visit.
        </AlertDescription>
      </Alert>
    );
  }

  // Render a neutral state while Next transitions.
  return (
    <div className="mx-auto max-w-2xl py-10">
      <Alert>
        <AlertTitle>Redirecting…</AlertTitle>
        <AlertDescription>
          Loading the template-driven clinical capture screen.
        </AlertDescription>
      </Alert>
    </div>
  );
}
