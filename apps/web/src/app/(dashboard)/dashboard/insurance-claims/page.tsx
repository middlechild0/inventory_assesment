"use client";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@visyx/ui/alert-dialog";
import { Button } from "@visyx/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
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
import { format } from "date-fns";
import { Download, Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { useBranch } from "@/app/(dashboard)/dashboard/branch-context";
import { useAuth } from "@/app/auth/_hooks/use-auth";
import { RouteGuard } from "@/app/auth/components/route-guard";
import { formatMoneyKes } from "@/components/clinical/components/formatters";
import { trpc } from "@/trpc/client";

type UnsettledExportRow = {
  patientNumber: string;
  nationalId: string | null;
  firstName: string;
  lastName: string;
  providerName: string;
  expectedAmount: number;
  amountReceived: number;
  balanceKes: number;
  status: string;
  invoiceId: string;
  createdAt: Date;
};

function downloadUnsettledXlsx(
  branchId: number,
  rows: UnsettledExportRow[],
  opts?: { insuranceProviderId?: number },
) {
  const sheetRows = rows.map((r) => ({
    "Patient #": r.patientNumber,
    "National ID": r.nationalId ?? "",
    "First name": r.firstName,
    "Last name": r.lastName,
    "Insurance provider": r.providerName,
    "Expected (KES)": r.expectedAmount,
    "Received (KES)": r.amountReceived,
    "Balance (KES)": r.balanceKes,
    Status: r.status,
    "Invoice ID": r.invoiceId,
    "Claim created (UTC)":
      r.createdAt instanceof Date
        ? r.createdAt.toISOString()
        : String(r.createdAt),
  }));

  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Unsettled claims");

  const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const stamp = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  })();
  const scope =
    opts?.insuranceProviderId != null
      ? `provider-${opts.insuranceProviderId}`
      : "all-providers";
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `insurance-unsettled-branch-${branchId}-${scope}-${stamp}.xlsx`;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const UNSETTLED_PAGE_SIZE = 25;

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

function InsuranceClaimsContent() {
  const { branches, activeBranchId, isBranchReady } = useBranch();
  const { hasPermission } = useAuth();
  const effectiveBranchId = activeBranchId ?? branches[0]?.id ?? null;
  const utils = trpc.useUtils();

  const canSettleClaims = hasPermission("billing:update_claim_status");

  const nowUtc = useMemo(() => new Date(), []);
  const [filterMonth, setFilterMonth] = useState(() =>
    String(nowUtc.getUTCMonth() + 1),
  );
  const [filterYear, setFilterYear] = useState(() =>
    String(nowUtc.getUTCFullYear()),
  );

  const [unsettledPage, setUnsettledPage] = useState(1);
  const [settledPage, setSettledPage] = useState(1);
  const [exportProviderFilter, setExportProviderFilter] =
    useState<string>("all");
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const claimCreatedFilter = useMemo(() => {
    const m = Number.parseInt(filterMonth, 10);
    const y = Number.parseInt(filterYear, 10);
    if (!Number.isFinite(m) || m < 1 || m > 12) return {};
    if (!Number.isFinite(y) || y < 2000 || y > 2100) return {};
    return {
      claimCreatedMonth: m,
      claimCreatedYear: y,
    };
  }, [filterMonth, filterYear]);

  const dashboardQuery = trpc.insuranceClaims.getDashboard.useQuery(
    {
      branchId: effectiveBranchId ?? 0,
      page: unsettledPage,
      settledPage,
      pageSize: UNSETTLED_PAGE_SIZE,
      ...claimCreatedFilter,
    },
    { enabled: isBranchReady && effectiveBranchId != null },
  );

  const yearOptions = useMemo(() => {
    const y = nowUtc.getUTCFullYear();
    const list: string[] = [];
    for (let i = y - 5; i <= y + 1; i++) {
      list.push(String(i));
    }
    return list;
  }, [nowUtc]);

  useEffect(() => {
    setUnsettledPage(1);
    setSettledPage(1);
    setExportProviderFilter("all");
  }, [effectiveBranchId]);

  useEffect(() => {
    setUnsettledPage(1);
    setSettledPage(1);
  }, [filterMonth, filterYear]);

  const unsettledTotalForClamp = dashboardQuery.data?.unsettledTotal ?? 0;
  const unsettledPsForClamp =
    dashboardQuery.data?.unsettledPageSize ?? UNSETTLED_PAGE_SIZE;
  useEffect(() => {
    const maxPage = Math.max(
      1,
      Math.ceil(unsettledTotalForClamp / Math.max(1, unsettledPsForClamp)),
    );
    if (unsettledPage > maxPage) {
      setUnsettledPage(maxPage);
    }
  }, [unsettledTotalForClamp, unsettledPsForClamp, unsettledPage]);

  const [settleConfirmOpen, setSettleConfirmOpen] = useState(false);
  const [settleClaimId, setSettleClaimId] = useState<string | null>(null);

  const unsettled = dashboardQuery.data?.unsettledClaims ?? [];
  const unsettledTotal = dashboardQuery.data?.unsettledTotal ?? 0;
  const unsettledPageSize =
    dashboardQuery.data?.unsettledPageSize ?? UNSETTLED_PAGE_SIZE;

  const settled = dashboardQuery.data?.settledClaims ?? [];
  const settledTotal = dashboardQuery.data?.settledTotal ?? 0;
  const settledPageSize =
    dashboardQuery.data?.settledPageSize ?? UNSETTLED_PAGE_SIZE;

  const settledTotalForClamp = settledTotal;
  useEffect(() => {
    const maxPage = Math.max(
      1,
      Math.ceil(settledTotalForClamp / Math.max(1, settledPageSize)),
    );
    if (settledPage > maxPage) {
      setSettledPage(maxPage);
    }
  }, [settledTotalForClamp, settledPageSize, settledPage]);

  const settleTarget = useMemo(() => {
    if (!settleClaimId) return null;
    return unsettled.find((c) => c.id === settleClaimId) ?? null;
  }, [settleClaimId, unsettled]);

  function openSettleDialog(claimId: string) {
    setSettleClaimId(claimId);
    setSettleConfirmOpen(true);
  }

  function closeSettleDialog() {
    setSettleConfirmOpen(false);
    setSettleClaimId(null);
  }

  const settleOneMut = trpc.insuranceClaims.settleOneClaim.useMutation({
    onSuccess: () => {
      toast.success("Claim settled.");
      closeSettleDialog();
      void dashboardQuery.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const canExportUnsettled = useMemo(() => {
    return (dashboardQuery.data?.unsettledTotal ?? 0) > 0;
  }, [dashboardQuery.data?.unsettledTotal]);

  const totalPages = Math.max(
    1,
    Math.ceil(unsettledTotal / Math.max(1, unsettledPageSize)),
  );
  const settledTotalPages = Math.max(
    1,
    Math.ceil(settledTotal / Math.max(1, settledPageSize)),
  );

  const handleDownloadXlsx = async () => {
    if (!effectiveBranchId || !canExportUnsettled) {
      toast.error("Nothing to export.");
      return;
    }
    setExportingXlsx(true);
    try {
      const rows = await utils.insuranceClaims.exportUnsettledClaims.fetch({
        branchId: effectiveBranchId,
        insuranceProviderId:
          exportProviderFilter === "all"
            ? undefined
            : Number.parseInt(exportProviderFilter, 10),
        ...claimCreatedFilter,
      });
      if (rows.length === 0) {
        toast.error("Nothing to export.");
        return;
      }
      downloadUnsettledXlsx(effectiveBranchId, rows, {
        insuranceProviderId:
          exportProviderFilter === "all"
            ? undefined
            : Number.parseInt(exportProviderFilter, 10),
      });
      toast.success(`Download started (${rows.length} rows).`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExportingXlsx(false);
    }
  };

  if (!isBranchReady) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading branch…
      </div>
    );
  }

  if (branches.length === 0 || effectiveBranchId == null) {
    return (
      <p className="text-muted-foreground text-sm">
        No branch selected. Choose a branch to view insurance claims.
      </p>
    );
  }

  const d = dashboardQuery.data;
  const listFilter = d?.listFilter ?? null;

  return (
    <div className="min-w-0 space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">
          Insurance claims
        </h1>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          <Select value={filterMonth} onValueChange={setFilterMonth}>
            <SelectTrigger
              className="w-[160px]"
              aria-label="Claim created month"
            >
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
          <Select value={filterYear} onValueChange={setFilterYear}>
            <SelectTrigger
              className="w-[100px]"
              aria-label="Claim created year"
            >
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

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Outstanding from insurers
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {dashboardQuery.isLoading
                ? "—"
                : formatMoneyKes(d?.kpis.outstandingKes ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Unsettled patients
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {dashboardQuery.isLoading ? "—" : (d?.kpis.openClaimsCount ?? 0)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Received (branch)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-semibold tabular-nums">
              {dashboardQuery.isLoading
                ? "—"
                : formatMoneyKes(d?.kpis.receivedToDateKes ?? 0)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">By provider</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!d?.byProvider.length ? (
            <p className="text-muted-foreground p-6 text-sm">None.</p>
          ) : (
            <div className="w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
              <Table className="w-full min-w-[18rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Provider</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Open claims</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.byProvider.map((row) => (
                    <TableRow key={row.providerId}>
                      <TableCell>{row.name}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoneyKes(row.outstanding)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row.claimCount}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="text-base">Outstanding</CardTitle>
        </CardHeader>
        <div className="flex flex-col gap-3 border-b px-6 py-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="w-full sm:max-w-xs">
            <Select
              value={exportProviderFilter}
              onValueChange={setExportProviderFilter}
              disabled={dashboardQuery.isLoading}
            >
              <SelectTrigger aria-label="Export scope">
                <SelectValue placeholder="Scope" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All insurance providers</SelectItem>
                {(d?.byProvider ?? []).map((p) => (
                  <SelectItem key={p.providerId} value={String(p.providerId)}>
                    {p.name} only
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="shrink-0 gap-2 self-end sm:self-auto"
            disabled={
              dashboardQuery.isLoading || exportingXlsx || !canExportUnsettled
            }
            onClick={() => void handleDownloadXlsx()}
          >
            {exportingXlsx ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Download XLSX
          </Button>
        </div>
        <CardContent className="min-w-0 p-0">
          {dashboardQuery.isLoading ? (
            <p className="text-muted-foreground p-6 text-sm">Loading…</p>
          ) : unsettledTotal === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">No rows.</p>
          ) : (
            <div className="w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
              <Table className="min-w-[52rem] w-full">
                <TableHeader>
                  <TableRow>
                    <TableHead>Patient</TableHead>
                    <TableHead className="whitespace-nowrap">
                      Patient #
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      National ID
                    </TableHead>
                    <TableHead>Provider</TableHead>
                    <TableHead className="text-right">Expected</TableHead>
                    <TableHead className="text-right">Received</TableHead>
                    <TableHead className="text-right">Balance</TableHead>
                    <TableHead>Status</TableHead>
                    {canSettleClaims ? (
                      <TableHead className="text-right">Action</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {unsettled.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        {c.firstName} {c.lastName}
                      </TableCell>
                      <TableCell className="font-mono text-sm tabular-nums">
                        {c.patientNumber}
                      </TableCell>
                      <TableCell className="font-mono text-sm tabular-nums">
                        {c.nationalId?.trim() ? c.nationalId : "—"}
                      </TableCell>
                      <TableCell>{c.providerName}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoneyKes(c.expectedAmount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoneyKes(c.amountReceived)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums font-medium">
                        {formatMoneyKes(c.balanceKes)}
                      </TableCell>
                      <TableCell className="text-xs">{c.status}</TableCell>
                      {canSettleClaims ? (
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => openSettleDialog(c.id)}
                          >
                            Settle
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
        {unsettledTotal > 0 ? (
          <div className="flex flex-col gap-3 border-t px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-sm">
              Showing{" "}
              <span className="text-foreground font-medium tabular-nums">
                {(unsettledPage - 1) * unsettledPageSize + 1}
              </span>
              –
              <span className="text-foreground font-medium tabular-nums">
                {Math.min(unsettledPage * unsettledPageSize, unsettledTotal)}
              </span>{" "}
              of{" "}
              <span className="text-foreground font-medium tabular-nums">
                {unsettledTotal}
              </span>
            </p>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={unsettledPage <= 1 || dashboardQuery.isFetching}
                onClick={() => setUnsettledPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-muted-foreground text-sm tabular-nums">
                Page {unsettledPage} / {totalPages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={
                  unsettledPage >= totalPages || dashboardQuery.isFetching
                }
                onClick={() =>
                  setUnsettledPage((p) => Math.min(totalPages, p + 1))
                }
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {listFilter ? (
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="text-base">Settled</CardTitle>
          </CardHeader>
          <CardContent className="min-w-0 p-0">
            {dashboardQuery.isLoading ? (
              <p className="text-muted-foreground p-6 text-sm">Loading…</p>
            ) : settledTotal === 0 ? (
              <p className="text-muted-foreground p-6 text-sm">No rows.</p>
            ) : (
              <div className="w-full overflow-x-auto overscroll-x-contain [-webkit-overflow-scrolling:touch]">
                <Table className="min-w-[56rem] w-full">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Patient</TableHead>
                      <TableHead className="whitespace-nowrap">
                        Patient #
                      </TableHead>
                      <TableHead className="whitespace-nowrap">
                        National ID
                      </TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead className="text-right">Expected</TableHead>
                      <TableHead className="text-right">Received</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="whitespace-nowrap">
                        Opened
                      </TableHead>
                      <TableHead className="whitespace-nowrap">
                        Updated
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {settled.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell>
                          {c.firstName} {c.lastName}
                        </TableCell>
                        <TableCell className="font-mono text-sm tabular-nums">
                          {c.patientNumber}
                        </TableCell>
                        <TableCell className="font-mono text-sm tabular-nums">
                          {c.nationalId?.trim() ? c.nationalId : "—"}
                        </TableCell>
                        <TableCell>{c.providerName}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoneyKes(c.expectedAmount)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoneyKes(c.amountReceived)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-medium">
                          {formatMoneyKes(c.balanceKes)}
                        </TableCell>
                        <TableCell className="text-xs">{c.status}</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {format(new Date(c.createdAt), "PPp")}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {format(new Date(c.updatedAt), "PPp")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
          {settledTotal > 0 ? (
            <div className="flex flex-col gap-3 border-t px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-muted-foreground text-sm">
                Showing{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {(settledPage - 1) * settledPageSize + 1}
                </span>
                –
                <span className="text-foreground font-medium tabular-nums">
                  {Math.min(settledPage * settledPageSize, settledTotal)}
                </span>{" "}
                of{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {settledTotal}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={settledPage <= 1 || dashboardQuery.isFetching}
                  onClick={() => setSettledPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-muted-foreground text-sm tabular-nums">
                  Page {settledPage} / {settledTotalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    settledPage >= settledTotalPages ||
                    dashboardQuery.isFetching
                  }
                  onClick={() =>
                    setSettledPage((p) => Math.min(settledTotalPages, p + 1))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      ) : null}

      <AlertDialog
        open={settleConfirmOpen}
        onOpenChange={(open) => {
          if (!settleOneMut.isPending && !open) {
            closeSettleDialog();
          }
        }}
      >
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Settle claim?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              {settleTarget && effectiveBranchId != null ? (
                <div className="space-y-2 text-left text-sm text-muted-foreground">
                  <p className="text-foreground">
                    <span className="font-medium">
                      {settleTarget.firstName} {settleTarget.lastName}
                    </span>
                    <span className="text-muted-foreground"> · </span>
                    <span className="font-mono text-sm">
                      {settleTarget.patientNumber}
                    </span>
                  </p>
                  <p>
                    <span className="text-muted-foreground">Insurer: </span>
                    {settleTarget.providerName}
                  </p>
                  <p className="font-semibold tabular-nums text-foreground">
                    {formatMoneyKes(settleTarget.balanceKes)} outstanding
                  </p>
                </div>
              ) : (
                <span />
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={settleOneMut.isPending}>
              Cancel
            </AlertDialogCancel>
            <Button
              type="button"
              disabled={settleOneMut.isPending || !settleTarget}
              onClick={() => {
                if (!effectiveBranchId || !settleTarget) return;
                void settleOneMut.mutateAsync({
                  branchId: effectiveBranchId,
                  claimId: settleTarget.id,
                });
              }}
            >
              {settleOneMut.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Recording…
                </>
              ) : (
                "Yes, record payment"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function InsuranceClaimsPage() {
  return (
    <RouteGuard required="billing:view_insurance_claims">
      <InsuranceClaimsContent />
    </RouteGuard>
  );
}
