"use client";

import { Alert, AlertDescription, AlertTitle } from "@visyx/ui/alert";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { use, useMemo } from "react";
import { useAuth } from "@/app/auth/_hooks/use-auth";
import { trpc } from "@/trpc/client";
import { useBranch } from "../../branch-context";
import { QueueDepartmentCard } from "../_components/queue-department-card";

export default function DepartmentQueuePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { id: departmentCode } = use(params);
  const decodedDepartmentCode = decodeURIComponent(departmentCode);
  const { activeBranchId: branchId } = useBranch();
  const canOpenWorkflow = hasPermission([
    "clinical:create_consultation",
    "billing:record_payment",
    "billing:edit_invoice",
    "patients:edit",
  ]);

  // Fetch the specific department pool
  const { data, isLoading, error } = trpc.queue.getDepartmentPool.useQuery(
    {
      branchId: branchId as number,
      departmentCode: decodedDepartmentCode,
    },
    {
      enabled: !!branchId && !!decodedDepartmentCode,
      staleTime: 0, // Always live via realtime invalidation
    },
  );

  const parsedDepartment = useMemo(() => {
    return {
      name: decodedDepartmentCode, // Backend returns normalized data mapped; UI just displays this or a localized string
      code: decodedDepartmentCode,
      patients: (data ?? []).map((p) => ({
        id: p.id,
        patientId: p.patient.id,
        ticketNumber: p.ticketNumber,
        status: p.status,
        priority: p.priority,
        patientName: `${p.patient.firstName} ${p.patient.lastName}`,
        visitTypeName: p.visitType.name,
        workflowStepIndex: p.workflowStepIndex,
        workflowStepCount: p.workflowStepCount,
        workflowProgressPercent: p.workflowProgressPercent,
      })),
    };
  }, [data, decodedDepartmentCode]);

  if (isLoading) {
    return (
      <div className="flex h-[50vh] flex-col items-center justify-center space-y-4">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground animate-pulse">
          Loading Department Queue...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive" className="max-w-xl mx-auto mt-8">
        <AlertTitle>Error Loading Queue</AlertTitle>
        <AlertDescription>{error.message}</AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Active Queue</h1>
          <p className="text-muted-foreground uppercase tracking-widest text-xs mt-1 font-semibold">
            {decodedDepartmentCode}
          </p>
        </div>
      </div>

      <div className="h-full min-h-[500px]">
        <QueueDepartmentCard
          department={parsedDepartment}
          onClickPatient={(patient) => {
            if (canOpenWorkflow) {
              router.push(
                `/dashboard/patients/${patient.patientId}/clinical/${patient.id}`,
              );
            }
          }}
        />
      </div>
    </div>
  );
}
