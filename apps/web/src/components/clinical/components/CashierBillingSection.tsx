"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@visyx/ui/alert-dialog";
import { Badge } from "@visyx/ui/badge";
import { Button } from "@visyx/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Input } from "@visyx/ui/input";
import { Label } from "@visyx/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@visyx/ui/select";
import { Textarea } from "@visyx/ui/textarea";
import { format } from "date-fns";
import * as React from "react";
import { formatMoneyKes } from "./formatters";
import type { CashierBillingActions, InvoiceSummary } from "./types";

type CashierBillingSectionProps = {
  invoiceSummary: InvoiceSummary;
  cashierBilling?: CashierBillingActions;
};

type PrintableReceipt = {
  receiptNumber: string;
  amount: number;
  paymentMode: "CASH" | "MPESA" | "CARD" | "INSURANCE";
  externalReference?: string | null;
  notes?: string | null;
  collectedAt: string;
};

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDateTimeParts(value: string) {
  const date = new Date(value);
  const datePart = Number.isNaN(date.getTime())
    ? value
    : format(date, "dd/MM/yyyy");
  const timePart = Number.isNaN(date.getTime()) ? "-" : format(date, "hh:mm a");
  return { datePart, timePart };
}

function buildReceiptHtml(
  invoiceSummary: InvoiceSummary,
  receipt: PrintableReceipt,
) {
  const { datePart, timePart } = formatDateTimeParts(receipt.collectedAt);
  const itemsHtml =
    invoiceSummary.lineItems && invoiceSummary.lineItems.length > 0
      ? invoiceSummary.lineItems
          .map(
            (line) => `
              <div class="item">
                <span class="desc">${escapeHtml(line.description)}</span>
                <span class="qty">${line.quantity}</span>
                <span class="amt">${escapeHtml(formatMoneyKes(line.total))}</span>
              </div>`,
          )
          .join("")
      : `<div class="item"><span class="desc">No line items</span><span class="qty">-</span><span class="amt">-</span></div>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Receipt ${escapeHtml(receipt.receiptNumber)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #f0f0f0; display: flex; justify-content: center; padding: 20px; font-family: "Courier New", Courier, monospace; }
    .receipt { width: 320px; background: #fff; border: 1px solid #ccc; color: #111; font-size: 12px; padding: 18px 16px 24px; }
    .header { text-align: center; margin-bottom: 10px; }
    .name { font-size: 15px; font-weight: 700; letter-spacing: 1px; color: #1a5fb4; text-transform: uppercase; }
    .sub { font-size: 11px; color: #444; margin-top: 2px; text-transform: uppercase; }
    .contact { font-size: 10px; color: #666; margin-top: 3px; }
    .dashed { border: none; border-top: 1px dashed #aaa; margin: 10px 0; }
    .solid { border: none; border-top: 1px solid #111; margin: 10px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 3px; }
    .label { color: #444; }
    .section-head { display: flex; justify-content: space-between; font-weight: 700; color: #444; font-size: 11px; margin-bottom: 6px; }
    .item { display: flex; justify-content: space-between; margin-bottom: 6px; }
    .desc { flex: 1; }
    .qty { width: 30px; text-align: center; }
    .amt { width: 85px; text-align: right; }
    .total-row { display: flex; justify-content: space-between; font-size: 15px; font-weight: 700; margin-top: 4px; }
    .total-row span:last-child { color: #1a5fb4; }
    .footer { text-align: center; font-size: 10px; color: #555; line-height: 1.6; margin-top: 6px; }
    .official { color: #1a5fb4; font-weight: 700; margin-top: 6px; }
    @media print {
      body { background: #fff; padding: 0; }
      .receipt { border: none; width: 100%; }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div class="name">${escapeHtml(invoiceSummary.hospitalName ?? "VISYX Hospital")}</div>
      <div class="sub">${escapeHtml(invoiceSummary.branchName ?? "Main Branch")}</div>
      <div class="contact">Official payment receipt</div>
    </div>
    <hr class="dashed" />
    <div class="row"><span class="label">Receipt No:</span><span><strong>${escapeHtml(receipt.receiptNumber)}</strong></span></div>
    <div class="row"><span class="label">Date:</span><span>${escapeHtml(datePart)}</span></div>
    <div class="row"><span class="label">Time:</span><span>${escapeHtml(timePart)}</span></div>
    <hr class="dashed" />
    <div class="row"><span class="label">Patient:</span><span><strong>${escapeHtml(invoiceSummary.patientLabel ?? "-")}</strong></span></div>
    <div class="row"><span class="label">Ticket:</span><span>${escapeHtml(invoiceSummary.ticketNumber ?? "-")}</span></div>
    <hr class="dashed" />
    <div class="section-head"><span>ITEM</span><span>QTY</span><span>AMOUNT</span></div>
    ${itemsHtml}
    <hr class="solid" />
    <div class="total-row"><span>TOTAL PAID</span><span>${escapeHtml(formatMoneyKes(receipt.amount))}</span></div>
    <hr class="dashed" />
    <div class="row"><span class="label">Payment method</span><span>${escapeHtml(receipt.paymentMode)}</span></div>
    ${
      receipt.externalReference
        ? `<div class="row"><span class="label">Reference</span><span>${escapeHtml(receipt.externalReference)}</span></div>`
        : ""
    }
    <div class="row"><span class="label">Status</span><span><strong>PAID</strong></span></div>
    <hr class="dashed" />
    <div class="footer">
      <div>Thank you for choosing ${escapeHtml(invoiceSummary.hospitalName ?? "VISYX Hospital")}.</div>
      <div class="official">*** OFFICIAL RECEIPT ***</div>
    </div>
  </div>
</body>
</html>`;
}

export function CashierBillingSection({
  invoiceSummary,
  cashierBilling,
}: CashierBillingSectionProps) {
  const [payMode, setPayMode] = React.useState<
    "CASH" | "MPESA" | "CARD" | "INSURANCE"
  >("CASH");
  const [payExternalRef, setPayExternalRef] = React.useState("");
  const [payNotes, setPayNotes] = React.useState("");
  const [receiptDialogOpen, setReceiptDialogOpen] = React.useState(false);
  const [printableReceipt, setPrintableReceipt] =
    React.useState<PrintableReceipt | null>(null);

  React.useEffect(() => {
    setPayExternalRef("");
    setPayNotes("");
    setPayMode("CASH");
  }, [invoiceSummary.invoiceId, invoiceSummary.status]);

  const handlePrintReceipt = React.useCallback(() => {
    if (!printableReceipt) return;
    const html = buildReceiptHtml(invoiceSummary, printableReceipt);

    // Hidden iframe (not window.open): avoids blank tabs when the browser blocks
    // cross-window document.write, and opens the normal system print dialog.
    const iframe = document.createElement("iframe");
    iframe.setAttribute(
      "title",
      `Print receipt ${printableReceipt.receiptNumber}`,
    );
    iframe.setAttribute(
      "style",
      "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none",
    );
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument ?? win?.document;
    if (!win || !doc) {
      iframe.remove();
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const cleanup = () => {
      iframe.remove();
    };

    setTimeout(() => {
      win.focus();
      win.print();
      setTimeout(cleanup, 500);
    }, 50);
  }, [invoiceSummary, printableReceipt]);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div
          className="h-1.5 border-b border-dashed border-border bg-muted/40"
          aria-hidden
        />
        <div className="border-b border-dashed border-border/80 px-5 pb-4 pt-5">
          <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Invoice summary
          </p>
          <p className="mt-2 text-center text-lg font-semibold tracking-tight">
            {formatMoneyKes(invoiceSummary.totalAmount)}
          </p>
          <p className="mt-1 text-center text-xs text-muted-foreground">
            {invoiceSummary.status === "PAID"
              ? "Paid in full"
              : invoiceSummary.status === "ISSUED"
                ? "Awaiting payment"
                : `Status: ${invoiceSummary.status}`}
          </p>
          {(invoiceSummary.ticketNumber || invoiceSummary.patientLabel) && (
            <dl className="mt-4 space-y-1.5 text-xs text-muted-foreground">
              {invoiceSummary.ticketNumber ? (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0">Ticket</dt>
                  <dd className="text-right font-medium tabular-nums text-foreground">
                    {invoiceSummary.ticketNumber}
                  </dd>
                </div>
              ) : null}
              {invoiceSummary.patientLabel ? (
                <div className="flex justify-between gap-4">
                  <dt className="shrink-0">Patient</dt>
                  <dd className="text-right font-medium text-foreground">
                    {invoiceSummary.patientLabel}
                  </dd>
                </div>
              ) : null}
            </dl>
          )}
        </div>

        <div className="px-5 py-4">
          <div className="mb-3 flex items-baseline justify-between border-b border-border pb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <span>Description</span>
            <span className="tabular-nums">Amount</span>
          </div>
          <ul className="space-y-2.5">
            {(invoiceSummary.lineItems?.length ?? 0) > 0 ? (
              invoiceSummary.lineItems!.map((line, i) => (
                <li
                  key={`${line.description}-${i}`}
                  className="flex gap-3 text-sm leading-snug"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">
                      {line.description}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {line.quantity} × {formatMoneyKes(line.unitPrice)}
                      {line.departmentCode ? ` · ${line.departmentCode}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 font-medium tabular-nums text-foreground">
                    {formatMoneyKes(line.total)}
                  </span>
                </li>
              ))
            ) : (
              <li className="text-sm text-muted-foreground">
                No line items yet. Add charges from earlier steps or below.
              </li>
            )}
          </ul>
        </div>

        <div className="space-y-0 border-t-2 border-border bg-muted/30 px-5 py-4">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Subtotal</span>
            <span className="font-medium tabular-nums">
              {formatMoneyKes(invoiceSummary.totalAmount)}
            </span>
          </div>
          <div className="mt-2 flex justify-between text-sm">
            <span className="text-muted-foreground">Amount paid</span>
            <span className="font-medium tabular-nums text-foreground">
              {formatMoneyKes(invoiceSummary.amountPaid)}
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-border pt-3">
            <span className="text-sm font-semibold uppercase tracking-wide text-foreground">
              Balance due
            </span>
            <span className="text-xl font-bold tracking-tight tabular-nums">
              {formatMoneyKes(
                Math.max(
                  0,
                  invoiceSummary.totalAmount - invoiceSummary.amountPaid,
                ),
              )}
            </span>
          </div>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">
            {invoiceSummary.lineItemsCount} line item
            {invoiceSummary.lineItemsCount === 1 ? "" : "s"} · settle once at
            cashier
          </p>
        </div>
      </div>

      {(invoiceSummary.payments?.length ?? 0) > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Payment history (audit)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {invoiceSummary.payments!.map((p) => (
              <div
                key={p.id}
                className="rounded-md border border-border/80 bg-muted/20 p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-semibold tabular-nums">
                    {formatMoneyKes(p.amount)}
                  </span>
                  <Badge variant="outline">{p.paymentMode}</Badge>
                </div>
                <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                  <div className="flex justify-between gap-2">
                    <dt>Receipt / ref</dt>
                    <dd className="text-right font-medium text-foreground">
                      {p.receiptNumber}
                    </dd>
                  </div>
                  {p.externalReference ? (
                    <div className="flex justify-between gap-2">
                      <dt>Transaction code</dt>
                      <dd className="text-right font-medium text-foreground">
                        {p.externalReference}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-2">
                    <dt>Collected by</dt>
                    <dd className="text-right text-foreground">
                      {p.collectorName}
                      <span className="text-muted-foreground">
                        {" "}
                        ({p.collectorRoleSnapshot})
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>When</dt>
                    <dd className="text-right">
                      {typeof p.collectedAt === "string"
                        ? p.collectedAt
                        : format(p.collectedAt, "yyyy-MM-dd HH:mm")}
                    </dd>
                  </div>
                  {p.notes ? (
                    <div className="pt-1 text-foreground">Note: {p.notes}</div>
                  ) : null}
                </dl>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {cashierBilling && invoiceSummary.status === "DRAFT" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Close invoice (finalize bill)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Lock line items and move to payment. No further charge edits after
              this until cashier adjustments (if permitted).
            </p>
            {cashierBilling.canIssueInvoice ? (
              <Button
                type="button"
                disabled={cashierBilling.issueInvoicePending}
                onClick={() => void cashierBilling.onIssueInvoice()}
              >
                {cashierBilling.issueInvoicePending
                  ? "Closing…"
                  : "Close invoice & issue bill"}
              </Button>
            ) : (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                You need billing permission to close this invoice.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {cashierBilling &&
      invoiceSummary.status === "ISSUED" &&
      Math.max(0, invoiceSummary.totalAmount - invoiceSummary.amountPaid) >
        0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              Record payment (who collects is saved)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Amount to collect (full balance)
                </span>
                <span className="font-bold tabular-nums">
                  {formatMoneyKes(
                    Math.max(
                      0,
                      invoiceSummary.totalAmount - invoiceSummary.amountPaid,
                    ),
                  )}
                </span>
              </div>
            </div>
            {cashierBilling.canRecordPayment ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>Payment method</Label>
                  <Select
                    value={payMode}
                    onValueChange={(v) =>
                      setPayMode(v as "CASH" | "MPESA" | "CARD" | "INSURANCE")
                    }
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CASH">Cash</SelectItem>
                      <SelectItem value="MPESA">M-Pesa</SelectItem>
                      <SelectItem value="CARD">Card</SelectItem>
                      <SelectItem value="INSURANCE">Insurance</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Transaction / external reference</Label>
                  <Input
                    className="bg-background"
                    value={payExternalRef}
                    onChange={(e) => setPayExternalRef(e.target.value)}
                    placeholder="e.g. M-Pesa transaction ID"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label>Notes (optional)</Label>
                  <Textarea
                    className="bg-background min-h-[72px]"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Any extra context for audit"
                  />
                </div>
                <div className="md:col-span-2">
                  <Button
                    type="button"
                    disabled={cashierBilling.recordPaymentPending}
                    onClick={() => {
                      const bal = Math.max(
                        0,
                        invoiceSummary.totalAmount - invoiceSummary.amountPaid,
                      );
                      if (bal <= 0) return;
                      void (async () => {
                        const result = await cashierBilling.onRecordPayment({
                          amount: bal,
                          paymentMode: payMode,
                          externalReference: payExternalRef.trim() || undefined,
                          notes: payNotes.trim() || undefined,
                        });
                        setPrintableReceipt({
                          receiptNumber: result.receiptNumber,
                          amount: bal,
                          paymentMode: result.paymentMode,
                          externalReference: result.externalReference,
                          notes: result.notes,
                          collectedAt:
                            typeof result.collectedAt === "string" &&
                            result.collectedAt.trim()
                              ? result.collectedAt
                              : new Date().toISOString(),
                        });
                        setReceiptDialogOpen(true);
                      })();
                    }}
                  >
                    {cashierBilling.recordPaymentPending
                      ? "Recording…"
                      : "Record payment & mark paid"}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-amber-700 dark:text-amber-400">
                You need permission to record payments.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {cashierBilling && invoiceSummary.status === "PAID" ? (
        <p className="text-center text-sm font-medium text-green-700 dark:text-green-400">
          Invoice fully paid — no further collection needed.
        </p>
      ) : null}

      <AlertDialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Payment saved successfully</AlertDialogTitle>
            <AlertDialogDescription>
              Receipt number{" "}
              <span className="font-semibold text-foreground">
                {printableReceipt?.receiptNumber ?? "-"}
              </span>{" "}
              was auto-generated. Print official receipt now?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Close</AlertDialogCancel>
            <AlertDialogAction type="button" onClick={handlePrintReceipt}>
              Print receipt
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
