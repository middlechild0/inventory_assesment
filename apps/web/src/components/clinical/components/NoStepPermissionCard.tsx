"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";

type NoStepPermissionCardProps = {
  departmentCode: string;
};

export function NoStepPermissionCard({
  departmentCode,
}: NoStepPermissionCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{departmentCode}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground">
          You do not have permission to view/edit this step form.
        </div>
      </CardContent>
    </Card>
  );
}
