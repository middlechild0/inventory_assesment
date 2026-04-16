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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@visyx/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@visyx/ui/table";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { formatMoneyKes } from "@/components/clinical/components/formatters";
import { trpc } from "@/trpc/client";

/**
 * Any one of these grants access to `/dashboard/reporting` and `reporting.getDashboard`.
 * Doctor-style activity (from clinical form saves) uses `clinical:create_consultation` or
 * `billing:add_line_item` + `clinical:view_consultations`. No money for that role in the API.
 */
const REPORTING_ACCESS = [
  "patients:view",
  "patients:view_kpis",
  "clinical:view_consultations",
  "clinical:view_prescriptions",
  "clinical:create_consultation",
  "billing:add_line_item",
  "queue:view",
  "accounting:view_dashboard",
] as const;

const MONTH_OPTIONS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
] as const;

function formatTs(d: Date) {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

type KpiLike = {
  label: string;
  value: number;
  unit?: "money" | "count";
  hint?: string;
};

function formatKpiValue(kpi: KpiLike) {
  if (kpi.unit === "money") {
    return formatMoneyKes(kpi.value);
  }
  return kpi.value.toLocaleString("en-KE");
}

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

function ReportingContent() {
  const { branches, activeBranchId, isBranchReady } = useBranch();

  const effectiveBranchId = activeBranchId ?? branches[0]?.id ?? null;

  const now = useMemo(() => new Date(), []);
  const [month, setMonth] = useState(() => String(now.getMonth() + 1));
  const [year, setYear] = useState(() => String(now.getFullYear()));

  const yearOptions = useMemo(() => {
    const y = now.getFullYear();
    const list: string[] = [];
    for (let i = y - 5; i <= y + 1; i++) {
      list.push(String(i));
    }
    return list;
  }, [now]);

  const yearNum = Number.parseInt(year, 10);
  const monthNum = Number.parseInt(month, 10);
  const monthInputReady =
    Number.isFinite(yearNum) && monthNum >= 1 && monthNum <= 12;

  const queryEnabled =
    isBranchReady && effectiveBranchId != null && monthInputReady;

  const { data, isLoading, error } = trpc.reporting.getDashboard.useQuery(
    {
      branchId: effectiveBranchId ?? 0,
      year: yearNum,
      month: monthNum,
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
        <h1 className="text-2xl font-semibold tracking-tight">Reporting</h1>
        <p className="text-muted-foreground text-sm">
          No branches are available. Add a branch or contact an administrator.
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <p className="text-destructive text-sm">
        Could not load reporting. Try again or contact support.
      </p>
    );
  }

  const showMoneyColumns = Boolean(data?.showMoney);
  /** Doctor / clinical activity hides invoice-related columns entirely. */
  const showPaymentColumn = data?.showPaymentStatusColumn !== false;
  const financialFiguresHidden =
    data && data.role === "clinical" && !data.showMoney;

  const reportingTableColCount =
    4 + (showMoneyColumns ? 2 : 0) + 1 + (showPaymentColumn ? 1 : 0) + 1;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reporting</h1>
          {data?.description?.trim() ? (
            <p className="text-muted-foreground mt-1 max-w-xl text-sm">
              {data.description}
            </p>
          ) : null}
          {financialFiguresHidden ? (
            <p className="text-muted-foreground mt-2 max-w-xl text-sm">
              KES totals and invoice amount columns require the{" "}
              <span className="text-foreground font-medium">
                View Financial Dashboard
              </span>{" "}
              permission (
              <code className="rounded bg-muted px-1 py-0.5 text-xs">
                accounting:view_dashboard
              </code>
              ).
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              {MONTH_OPTIONS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-[100px]">
              <SelectValue placeholder="Year" />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {data?.title ? (
        <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
          {data.title}
        </p>
      ) : null}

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
                {isLoading ? "—" : formatKpiValue(kpi)}
              </p>
            </CardContent>
          </Card>
        ))}
        {isLoading && !data
          ? [1, 2, 3, 4].map((i) => (
              <Card key={i}>
                <CardHeader className="pb-2">
                  <div className="h-4 w-24 rounded bg-muted" />
                </CardHeader>
                <CardContent>
                  <div className="h-8 w-16 rounded bg-muted" />
                </CardContent>
              </Card>
            ))
          : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {data?.role === "doctor" ? "Your workflow activity" : "Patients"}
          </CardTitle>
          {data?.rows.length === 0 ? (
            <CardDescription>No visits for this period.</CardDescription>
          ) : null}
        </CardHeader>
        <CardContent className="p-0">
          {data?.rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">
              No visits this month.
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
                    <TableHead>
                      {data?.role === "doctor" ? "Department / notes" : "Notes"}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell
                        colSpan={reportingTableColCount}
                        className="text-muted-foreground"
                      >
                        Loading…
                      </TableCell>
                    </TableRow>
                  ) : (
                    data?.rows.map((row) => (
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
                        <TableCell className="max-w-[220px] truncate text-muted-foreground text-xs">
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

export default function ReportingPage() {
  return (
    <RouteGuard required={[...REPORTING_ACCESS]}>
      <ReportingContent />
    </RouteGuard>
  );
}
