"use client";

import { Alert, AlertDescription, AlertTitle } from "@visyx/ui/alert";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/auth/_hooks/use-auth";
import { trpc } from "@/trpc/client";
import { useBranch } from "../branch-context";
import { QueueDepartmentCard } from "./_components/queue-department-card";

export default function QueueGlobalOverviewPage() {
  const router = useRouter();
  const { hasPermission } = useAuth();
  const { activeBranchId: branchId } = useBranch();

  const { data, isLoading, error } = trpc.queue.getGlobalOverview.useQuery(
    { branchId: branchId as number },
    {
      enabled: !!branchId,
      staleTime: 0, // Always rely on live data invalidated by Realtime
    },
  );

  if (isLoading) {
    return (
      <div className="flex h-[50vh] flex-col items-center justify-center space-y-4">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
        <p className="text-muted-foreground animate-pulse">
          Loading Live Queue...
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

  const departments = data ?? [];
  const canOpenWorkflow = hasPermission([
    "clinical:create_consultation",
    "billing:record_payment",
    "billing:edit_invoice",
    "patients:edit",
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Queue Overview</h1>
          <p className="text-muted-foreground">
            Live patient progress across all incomplete visits by department.
          </p>
        </div>
      </div>

      {departments.length === 0 ? (
        <div className="flex flex-col items-center justify-center space-y-3 py-24 text-muted-foreground rounded-lg border border-dashed">
          <p className="text-lg">No incomplete visits in the queue.</p>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 items-stretch">
          {departments.map((dept) => (
            <div key={dept.code} className="min-w-0">
              <QueueDepartmentCard
                department={dept}
                onClickPatient={(patient) => {
                  if (canOpenWorkflow) {
                    router.push(
                      `/dashboard/patients/${patient.patientId}/clinical/${patient.id}`,
                    );
                  }
                }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
