"use client";

import { Badge } from "@visyx/ui/badge";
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
import Link from "next/link";
import { useMemo } from "react";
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

function DashboardContent() {
  const { branches, activeBranchId, isBranchReady } = useBranch();
  const now = useMemo(() => new Date(), []);
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const effectiveBranchId = activeBranchId ?? branches[0]?.id ?? null;
  const queryEnabled = isBranchReady && effectiveBranchId != null;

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
        <CardHeader>
          <CardTitle className="text-base">Patients</CardTitle>
          <CardDescription>
            Visit-level list for this branch and current month.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {!data?.rows.length ? (
            <p className="text-muted-foreground p-6 text-sm">
              No patient activity for this period.
            </p>
          ) : (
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
