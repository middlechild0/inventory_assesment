import { Badge } from "@visyx/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { ScrollArea } from "@visyx/ui/scroll-area";
import { AlertCircle, Clock, PauseCircle, PlayCircle } from "lucide-react";
import { QueuePatientActions } from "./queue-patient-actions";

export type QueuePatient = {
  id: string;
  patientId: string;
  ticketNumber: string;
  status: "WAITING" | "IN_PROGRESS" | "ON_HOLD" | "DONE";
  priority: "NORMAL" | "URGENT";
  patientName: string;
  visitTypeName?: string;
  /** Current step in visit-type workflow (1-based), if known */
  workflowStepIndex?: number;
  workflowStepCount?: number;
  /** 0–100 fill toward end of workflow */
  workflowProgressPercent?: number;
};

interface QueueDepartmentCardProps {
  department: {
    name: string;
    code: string;
    patients: QueuePatient[];
  };
  onClickPatient?: (patient: QueuePatient) => void;
}

export function QueueDepartmentCard({
  department,
  onClickPatient,
}: QueueDepartmentCardProps) {
  const statusRank = (s: QueuePatient["status"]) =>
    s === "IN_PROGRESS" ? 0 : s === "ON_HOLD" ? 1 : s === "WAITING" ? 2 : 3;

  // Serving first, then on hold, then waiting; then urgent, then ticket
  const sortedPatients = [...department.patients].sort((a, b) => {
    const ra = statusRank(a.status);
    const rb = statusRank(b.status);
    if (ra !== rb) return ra - rb;
    if (a.priority === "URGENT" && b.priority !== "URGENT") return -1;
    if (b.priority === "URGENT" && a.priority !== "URGENT") return 1;
    return a.ticketNumber.localeCompare(b.ticketNumber);
  });

  return (
    <Card className="flex h-full flex-col border-border/50 shadow-sm transition-all">
      <CardHeader className="border-b bg-muted/20 pb-4 pt-5">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg font-semibold tracking-tight">
            {department.name}
          </CardTitle>
          <Badge variant="secondary" className="rounded-full px-2.5">
            {department.patients.length} Open
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex-1 p-0">
        <ScrollArea className="h-full max-h-[400px]">
          {sortedPatients.length === 0 ? (
            <div className="flex flex-col items-center justify-center space-y-3 py-10 text-muted-foreground">
              <Clock className="size-8 opacity-20" />
              <p className="text-sm">Queue is currently empty</p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {sortedPatients.map((patient) => (
                <div
                  key={patient.id}
                  onClick={() => onClickPatient?.(patient)}
                  className={`flex cursor-pointer items-center justify-between border-l-2 p-4 transition-colors hover:bg-muted/50 ${
                    patient.status === "IN_PROGRESS"
                      ? "border-l-primary bg-primary/5"
                      : patient.status === "ON_HOLD"
                        ? "border-l-amber-500 bg-amber-500/10"
                        : "border-l-transparent"
                  }`}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      onClickPatient?.(patient);
                    }
                  }}
                >
                  <div className="flex items-center space-x-4">
                    <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground font-semibold">
                      {patient.ticketNumber}
                    </div>
                    <div>
                      <p className="font-medium leading-none mb-1.5 flex items-center space-x-2">
                        <span>{patient.patientName}</span>
                        {patient.priority === "URGENT" && (
                          <AlertCircle className="size-3.5 text-destructive" />
                        )}
                      </p>
                      {patient.visitTypeName ? (
                        <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                          {patient.visitTypeName}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {patient.status === "IN_PROGRESS" ? (
                          <Badge
                            variant="default"
                            className="text-[10px] font-bold uppercase px-1.5 py-0"
                          >
                            <PlayCircle className="mr-1 size-3" />
                            Serving
                          </Badge>
                        ) : patient.status === "ON_HOLD" ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/80 bg-amber-500/15 text-[10px] font-bold uppercase text-amber-950 dark:text-amber-100 px-1.5 py-0"
                          >
                            <PauseCircle className="mr-1 size-3" />
                            On hold
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-[10px] uppercase text-muted-foreground py-0"
                          >
                            Waiting
                          </Badge>
                        )}
                      </div>
                      {patient.workflowStepCount != null &&
                      patient.workflowStepCount > 0 ? (
                        <div className="mt-2 max-w-[220px] space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                            <span>Visit progress</span>
                            <span className="tabular-nums">
                              {patient.workflowStepIndex ?? 0}/
                              {patient.workflowStepCount}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className="h-full rounded-full bg-blue-600 transition-[width] duration-300 ease-out dark:bg-blue-500"
                              style={{
                                width: `${patient.workflowProgressPercent ?? 0}%`,
                              }}
                            />
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <QueuePatientActions patient={patient} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
