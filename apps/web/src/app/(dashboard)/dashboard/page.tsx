"use client";

import { Badge } from "@visyx/ui/badge";
import { Button } from "@visyx/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@visyx/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@visyx/ui/table";
import { Download, Loader2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { formatMoneyKes } from "@/components/clinical/components/formatters";
import { trpc } from "@/trpc/client";

const DASHBOARD_ACCESS = [
  "patients:view",
  "patients:view_kpis",
  "clinical:view_consultations",
  "clinical:view_prescriptions",
  "clinical:create_consultation",
  "billing:add_line_item",
  "queue:view",
  "accounting:view_dashboard",
] as const;

type QueueStatus = "WAITING" | "IN_PROGRESS" | "DONE" | "ON_HOLD";
type PaymentBadge = "none" | "draft" | "partial" | "paid" | "voided" | "unpaid";

const badgeBase =
  "!rounded-full !border-0 px-3 py-0.5 text-xs font-semibold !text-white shadow-none";

function QueueStatusBadge({ status }: { status: QueueStatus }) {
  const config: Record<QueueStatus, { label: string; tone: "green" | "red" }> =
    {
      WAITING: { label: "Waiting", tone: "red" },
      IN_PROGRESS: { label: "In progress", tone: "green" },
      DONE: { label: "Done", tone: "green" },
      ON_HOLD: { label: "On hold", tone: "red" },
    };
  const c = config[status];
  const bg =
    c.tone === "green"
      ? "!bg-green-500 hover:!bg-green-600"
      : "!bg-red-500 hover:!bg-red-600";
  return (
    <Badge variant="secondary" className={`${badgeBase} ${bg}`}>
      {c.label}
    </Badge>
  );
}

function PaymentStatusBadge({ status }: { status: PaymentBadge }) {
  const config: Record<
    PaymentBadge,
    { label: string; tone: "green" | "red" | "neutral" }
  > = {
    none: { label: "No invoice", tone: "neutral" },
    draft: { label: "Draft", tone: "neutral" },
    partial: { label: "Partial", tone: "neutral" },
    paid: { label: "Paid", tone: "green" },
    voided: { label: "Voided", tone: "red" },
    unpaid: { label: "Unpaid", tone: "red" },
  };
  const c = config[status];
  const bg =
    c.tone === "green"
      ? "!bg-green-500 hover:!bg-green-600"
      : c.tone === "red"
        ? "!bg-red-500 hover:!bg-red-600"
        : "!bg-zinc-500 hover:!bg-zinc-600";
  return (
    <Badge variant="secondary" className={`${badgeBase} ${bg}`}>
      {c.label}
    </Badge>
  );
}

function formatTs(d: Date) {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

function downloadDayEndXlsx(
  branchId: number,
  rows: Array<{
    occurredAt: Date;
    patientNumber: string;
    firstName: string;
    lastName: string;
    ticketNumber: string;
    queueStatus: string;
    paymentStatus: string;
    detail: string;
    invoice?: { invoiceTotal: number; amountPaid: number } | null;
  }>,
  showMoney: boolean,
  showPaymentColumn: boolean,
) {
  const sheetRows = rows.map((row) => ({
    When:
      row.occurredAt instanceof Date
        ? row.occurredAt.toISOString()
        : String(row.occurredAt),
    "Patient #": row.patientNumber,
    Name: `${row.firstName} ${row.lastName}`.trim(),
    Ticket: row.ticketNumber || "",
    ...(showMoney
      ? {
          "Total (KES)": row.invoice?.invoiceTotal ?? "",
          "Paid (KES)": row.invoice?.amountPaid ?? "",
        }
      : {}),
    "Queue status": row.queueStatus,
    ...(showPaymentColumn ? { "Payment status": row.paymentStatus } : {}),
    Notes: row.detail || "",
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Day End");
  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const stamp = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dashboard-day-end-branch-${branchId}-${stamp}.xlsx`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function DashboardContent() {
  const { branches, activeBranchId, isBranchReady } = useBranch();
  const [isExporting, setIsExporting] = useState(false);
  const now = useMemo(() => new Date(), []);
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const effectiveBranchId = activeBranchId ?? branches[0]?.id ?? null;
  const queryEnabled = isBranchReady && effectiveBranchId != null;
  const utils = trpc.useUtils();

  const { data, isLoading, error } = trpc.reporting.getDashboard.useQuery(
    {
      branchId: effectiveBranchId ?? 0,
      year,
      month,
    },
    { enabled: queryEnabled },
  );

  if (!isBranchReady) {
    return (
      <div className="space-y-4">
        <div className="h-7 w-48 rounded-md bg-muted" />
        <div className="grid gap-4 md:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-lg bg-muted" />
          ))}
        </div>
      </div>
    );
  }

  if (branches.length === 0 || effectiveBranchId == null) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground text-sm">
          No branches are available. Add a branch or contact an administrator.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-destructive text-sm">
        Could not load dashboard. Try again or contact support.
      </p>
    );
  }

  const showMoneyColumns = Boolean(data?.showMoney);
  const showPaymentColumn = data?.showPaymentStatusColumn !== false;
  const colCount =
    4 + (showMoneyColumns ? 2 : 0) + 1 + (showPaymentColumn ? 1 : 0) + 1;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Branch Performance
        </h1>
        <p className="text-muted-foreground text-sm">
          Dynamic KPIs and patient activity for the active branch.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(data?.kpis ?? []).map((kpi) => (
          <Card key={kpi.label}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">{kpi.label}</CardTitle>
              {kpi.hint ? (
                <CardDescription className="text-xs leading-snug">
                  {kpi.hint}
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">
                {isLoading
                  ? "—"
                  : kpi.unit === "money"
                    ? formatMoneyKes(kpi.value)
                    : kpi.value.toLocaleString("en-KE")}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">Patients</CardTitle>
            <CardDescription>
              Visit-level list for this branch and current month.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!queryEnabled || isExporting || isLoading}
            onClick={async () => {
              if (!effectiveBranchId) return;
              setIsExporting(true);
              try {
                const dayEnd = await utils.reporting.exportDayEnd.fetch({
                  branchId: effectiveBranchId,
                });
                downloadDayEndXlsx(
                  effectiveBranchId,
                  dayEnd.rows,
                  dayEnd.showMoney,
                  dayEnd.showPaymentStatusColumn !== false,
                );
                toast.success("Day-end Excel downloaded");
              } catch {
                toast.error("Failed to download day-end report");
              } finally {
                setIsExporting(false);
              }
            }}
          >
            {isExporting ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Download className="mr-2 size-4" />
            )}
            Download Excel
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {!data?.rows.length ? (
            <p className="text-muted-foreground p-6 text-sm">
              No patient activity for this period.
            </p>
          ) : (
            <div className="w-full overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Patient #</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Ticket</TableHead>
                    {showMoneyColumns ? (
                      <>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                      </>
                    ) : null}
                    <TableHead>Queue status</TableHead>
                    {showPaymentColumn ? (
                      <TableHead>Payment status</TableHead>
                    ) : null}
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell
                        colSpan={colCount}
                        className="text-muted-foreground"
                      >
                        Loading...
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatTs(row.occurredAt)}
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/dashboard/patients/${row.patientId}`}
                            className="text-primary font-medium underline-offset-4 hover:underline"
                          >
                            {row.patientNumber}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/dashboard/patients/${row.patientId}`}
                            className="hover:underline"
                          >
                            {row.firstName} {row.lastName}
                          </Link>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.ticketNumber}
                        </TableCell>
                        {showMoneyColumns ? (
                          <>
                            <TableCell className="text-right tabular-nums">
                              {row.invoice
                                ? formatMoneyKes(row.invoice.invoiceTotal)
                                : "—"}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {row.invoice
                                ? formatMoneyKes(row.invoice.amountPaid)
                                : "—"}
                            </TableCell>
                          </>
                        ) : null}
                        <TableCell>
                          <QueueStatusBadge
                            status={row.queueStatus as QueueStatus}
                          />
                        </TableCell>
                        {showPaymentColumn ? (
                          <TableCell>
                            <PaymentStatusBadge
                              status={row.paymentStatus as PaymentBadge}
                            />
                          </TableCell>
                        ) : null}
                        <TableCell className="max-w-[240px] truncate text-muted-foreground text-xs">
                          {row.detail || "—"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <RouteGuard required={[...DASHBOARD_ACCESS]}>
      <DashboardContent />
    </RouteGuard>
  );
}
