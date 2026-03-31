"use client";

import { Badge } from "@visyx/ui/badge";
import { Card, CardContent } from "@visyx/ui/card";
import { format } from "date-fns";

type VisitPatientBannerProps = {
  patientName: string;
  patientNumber: string | null;
  ticketNumber: string;
  registeredAt: Date | string;
};

export function VisitPatientBanner({
  patientName,
  patientNumber,
  ticketNumber,
  registeredAt,
}: VisitPatientBannerProps) {
  const when =
    typeof registeredAt === "string"
      ? new Date(registeredAt)
      : registeredAt;

  return (
    <Card className="border-border/80 bg-muted/20">
      <CardContent className="flex flex-wrap items-center gap-3 py-4">
        <div className="min-w-0 flex-1">
          <p className="text-lg font-semibold tracking-tight">{patientName}</p>
          <p className="text-muted-foreground text-sm">
            {patientNumber
              ? `Patient #${patientNumber}`
              : "Patient number unavailable"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary" className="font-mono">
            Ticket {ticketNumber}
          </Badge>
          <Badge variant="outline">
            Arrived {format(when, "MMM d, yyyy HH:mm")}
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
