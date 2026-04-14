import { TRPCError } from "@trpc/server";
import { db } from "@visyx/db/client";
import {
  billableItems,
  branches,
  departments,
  insuranceClaims,
  insuranceProviderSchemes,
  insuranceProviders,
  invoiceLineItemOverrides,
  invoiceLineItems,
  invoices,
  payments,
  priceBookEntries,
  priceBooks,
  products,
  services,
  taxRates,
  userProfiles,
  visits,
} from "@visyx/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type {
  AddLineItemInput,
  AddManualLineItemInput,
  GetInvoiceForVisitInput,
  GetStepChargeOptionsInput,
  IssueInvoiceInput,
  RecordPaymentInput,
  RemoveLineItemInput,
  UpdateManualLineItemInput,
  UpsertStepChargeInput,
} from "./schemas";

// ─── Helper: lock the invoice row and return it ───────────────────────────────
// Uses a typed sql<> to avoid QueryResult<Record<...>> cast issues.
async function lockInvoiceRow(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  invoiceId: string,
) {
  const rows = await tx.execute(
    sql`SELECT id::text, status, total_amount::int FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`,
  );
  const row = rows.rows[0] as
    | { id: string; status: string; total_amount: number }
    | undefined;
  return row ?? null;
}

async function lockInvoiceRowByVisitId(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  visitId: string,
) {
  const rows = await tx.execute(
    sql`SELECT id::text, status, total_amount::int FROM invoices WHERE visit_id = ${visitId}::uuid FOR UPDATE`,
  );
  const row = rows.rows[0] as
    | { id: string; status: string; total_amount: number }
    | undefined;
  return row ?? null;
}

// ─── Helper: recompute and update invoice total inside a tx ──────────────────
// Never does read-modify-write; always sums from `invoice_line_items`.
async function recomputeInvoiceTotal(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  invoiceId: string,
) {
  await tx
    .update(invoices)
    .set({
      totalAmount: sql<number>`COALESCE(
        (SELECT SUM(total) FROM invoice_line_items WHERE invoice_id = ${invoiceId}::uuid),
        0
      )`,
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, invoiceId));
}

function toReceiptToken(value: string | null | undefined, fallback: string) {
  const cleaned = (value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 6);
  return cleaned || fallback;
}

function generateReceiptNumber(params: {
  hospitalName: string;
  branchCode?: string | null;
  branchName?: string | null;
  invoiceId: string;
}) {
  const hospitalToken = toReceiptToken(params.hospitalName, "HOSP");
  const branchToken = toReceiptToken(
    params.branchCode ?? params.branchName,
    "MAIN",
  );
  const year = new Date().getFullYear();
  const invoiceToken = params.invoiceId
    .replace(/-/g, "")
    .slice(0, 6)
    .toUpperCase();
  return `${hospitalToken}-${branchToken}-${year}-${invoiceToken}`;
}

export class BillingService {
  /**
   * Returns the full enriched invoice (with line items) for a given visit.
   */
  async getInvoiceForVisit(input: GetInvoiceForVisitInput) {
    const [visit] = await db
      .select({
        id: visits.id,
        priceBookId: visits.priceBookId,
        branchId: visits.branchId,
      })
      .from(visits)
      .where(eq(visits.id, input.visitId))
      .limit(1);

    if (!visit) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Visit not found" });
    }

    const [invoice] = await db
      .select()
      .from(invoices)
      .where(eq(invoices.visitId, input.visitId))
      .limit(1);

    if (!invoice) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No invoice found for this visit",
      });
    }

    const lineItems = await db
      .select({
        id: invoiceLineItems.id,
        billableItemId: invoiceLineItems.billableItemId,
        billableItemName: invoiceLineItems.description,
        unitPrice: invoiceLineItems.unitPrice,
        quantity: invoiceLineItems.quantity,
        subtotal: invoiceLineItems.subtotal,
        vatAmount: invoiceLineItems.vatAmount,
        total: invoiceLineItems.total,
        isOverridden: invoiceLineItems.isOverridden,
        departmentSource: invoiceLineItems.departmentSource,
        departmentSourceCode: invoiceLineItems.departmentSourceCode,
        isManual: invoiceLineItems.isManual,
        enteredById: invoiceLineItems.enteredById,
        chargeNote: invoiceLineItems.chargeNote,
        createdAt: invoiceLineItems.createdAt,
      })
      .from(invoiceLineItems)
      .where(eq(invoiceLineItems.invoiceId, invoice.id))
      .orderBy(invoiceLineItems.createdAt);

    const paymentRowsRaw = await db
      .select({
        id: payments.id,
        amount: payments.amount,
        paymentMode: payments.paymentMode,
        receiptNumber: payments.receiptNumber,
        collectedById: payments.collectedById,
        collectorRoleSnapshot: payments.collectorRoleSnapshot,
        externalReference: payments.externalReference,
        notes: payments.notes,
        collectedAt: payments.collectedAt,
        createdAt: payments.createdAt,
        collectorFirstName: userProfiles.firstName,
        collectorLastName: userProfiles.lastName,
        collectorEmail: userProfiles.email,
      })
      .from(payments)
      .leftJoin(userProfiles, eq(payments.collectedById, userProfiles.userId))
      .where(eq(payments.invoiceId, invoice.id))
      .orderBy(payments.createdAt);

    const paymentRows = paymentRowsRaw.map((p) => {
      const name = [p.collectorFirstName, p.collectorLastName]
        .filter(Boolean)
        .join(" ")
        .trim();
      const collectorName =
        name || p.collectorEmail || p.collectedById.slice(0, 8);
      return {
        id: p.id,
        amount: p.amount,
        paymentMode: p.paymentMode,
        receiptNumber: p.receiptNumber,
        collectedById: p.collectedById,
        collectorRoleSnapshot: p.collectorRoleSnapshot,
        externalReference: p.externalReference,
        notes: p.notes,
        collectedAt: p.collectedAt,
        createdAt: p.createdAt,
        collectorName,
      };
    });

    return {
      invoice,
      lineItems,
      payments: paymentRows,
      priceBookId: visit.priceBookId,
    };
  }

  async getStepChargeOptions(input: GetStepChargeOptionsInput) {
    const [visit] = await db
      .select({
        id: visits.id,
        priceBookId: visits.priceBookId,
        branchId: visits.branchId,
      })
      .from(visits)
      .where(eq(visits.id, input.visitId))
      .limit(1);
    if (!visit) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Visit not found" });
    }
    const allPriceBooks = await db
      .select({
        id: priceBooks.id,
        name: priceBooks.name,
        type: priceBooks.type,
        branchId: priceBooks.branchId,
      })
      .from(priceBooks)
      .where(
        and(
          eq(priceBooks.isActive, true),
          eq(priceBooks.branchId, visit.branchId),
        ),
      );

    const selectedPriceBookId =
      input.priceBookId ?? visit.priceBookId ?? allPriceBooks[0]?.id ?? null;

    if (!selectedPriceBookId) {
      return {
        defaultPriceBookId: null,
        priceBooks: [],
        entries: [],
      };
    }

    const entries = await db
      .select({
        billableItemId: billableItems.id,
        name: billableItems.name,
        type: billableItems.type,
        basePrice: priceBookEntries.price,
      })
      .from(priceBookEntries)
      .innerJoin(
        billableItems,
        eq(priceBookEntries.billableItemId, billableItems.id),
      )
      .where(
        and(
          eq(priceBookEntries.priceBookId, selectedPriceBookId),
          eq(billableItems.isActive, true),
        ),
      );

    return {
      defaultPriceBookId: selectedPriceBookId,
      priceBooks: allPriceBooks,
      entries,
    };
  }

  async upsertStepCharge(
    input: UpsertStepChargeInput,
    {
      actorUserId,
      hasOverridePermission,
    }: { actorUserId: string; hasOverridePermission: boolean },
  ) {
    return await db.transaction(async (tx) => {
      const [visit] = await tx
        .select({ id: visits.id, priceBookId: visits.priceBookId })
        .from(visits)
        .where(eq(visits.id, input.visitId))
        .limit(1);
      if (!visit) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Visit not found" });
      }
      const invoice = await lockInvoiceRowByVisitId(tx, input.visitId);
      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found for this visit",
        });
      }
      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Cannot edit items on invoice status "${invoice.status}"`,
        });
      }

      const [billable] = await tx
        .select({
          id: billableItems.id,
          name: billableItems.name,
          serviceId: billableItems.serviceId,
          productId: billableItems.productId,
        })
        .from(billableItems)
        .where(
          and(
            eq(billableItems.id, input.billableItemId),
            eq(billableItems.isActive, true),
          ),
        )
        .limit(1);
      if (!billable) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Billable item not found or inactive",
        });
      }

      const [priceEntry] = await tx
        .select({ price: priceBookEntries.price })
        .from(priceBookEntries)
        .where(
          and(
            eq(priceBookEntries.priceBookId, input.priceBookId),
            eq(priceBookEntries.billableItemId, billable.id),
          ),
        )
        .limit(1);
      if (!priceEntry) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Selected item has no configured price in this visit's price book",
        });
      }

      if (input.adjustmentAmount !== 0 && !hasOverridePermission) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Price adjustments require billing:override_price permission",
        });
      }

      const unitPrice = Math.max(0, priceEntry.price + input.adjustmentAmount);
      const quantity = input.quantity;

      let vatExempt = true;
      if (billable.serviceId) {
        const [svc] = await tx
          .select({ vatExempt: services.vatExempt })
          .from(services)
          .where(eq(services.id, billable.serviceId))
          .limit(1);
        vatExempt = svc?.vatExempt ?? true;
      } else if (billable.productId) {
        const [prd] = await tx
          .select({ vatExempt: products.vatExempt })
          .from(products)
          .where(eq(products.id, billable.productId))
          .limit(1);
        vatExempt = prd?.vatExempt ?? false;
      }

      let vatAmount = 0;
      if (!vatExempt) {
        const [defaultTax] = await tx
          .select({ rate: taxRates.rate })
          .from(taxRates)
          .where(and(eq(taxRates.isDefault, true), eq(taxRates.isActive, true)))
          .limit(1);
        if (defaultTax) {
          vatAmount = Math.round(
            (unitPrice * quantity * defaultTax.rate) / 100,
          );
        }
      }

      const [dept] = await tx
        .select({ name: departments.name })
        .from(departments)
        .where(eq(departments.code, input.departmentCode))
        .limit(1);

      const subtotal = unitPrice * quantity;
      const total = subtotal + vatAmount;
      const [existingStepLine] = await tx
        .select()
        .from(invoiceLineItems)
        .where(
          and(
            eq(invoiceLineItems.invoiceId, invoice.id),
            eq(invoiceLineItems.departmentSourceCode, input.departmentCode),
          ),
        )
        .limit(1);

      const notePrefix = "[STEP_CHARGE]";
      const chargeNote = input.note?.trim()
        ? `${notePrefix} ${input.note.trim()}`
        : notePrefix;

      if (!existingStepLine) {
        const [created] = await tx
          .insert(invoiceLineItems)
          .values({
            invoiceId: invoice.id,
            billableItemId: billable.id,
            description: billable.name,
            unitPrice,
            quantity,
            subtotal,
            vatAmount,
            total,
            isOverridden: input.adjustmentAmount !== 0,
            isManual: false,
            enteredById: actorUserId,
            chargeNote,
            departmentSource: dept?.name ?? input.departmentCode,
            departmentSourceCode: input.departmentCode,
          })
          .returning();
        if (input.adjustmentAmount !== 0 && created) {
          await tx.insert(invoiceLineItemOverrides).values({
            lineItemId: created.id,
            originalPrice: priceEntry.price,
            newPrice: unitPrice,
            reason: "CORRECTION",
            note: `Step charge adjustment (${input.adjustmentAmount})`,
            changedById: actorUserId,
          });
        }
      } else {
        await tx
          .update(invoiceLineItems)
          .set({
            billableItemId: billable.id,
            description: billable.name,
            unitPrice,
            quantity,
            subtotal,
            vatAmount,
            total,
            isOverridden: input.adjustmentAmount !== 0,
            isManual: false,
            enteredById: actorUserId,
            chargeNote,
            departmentSource: dept?.name ?? input.departmentCode,
            departmentSourceCode: input.departmentCode,
          })
          .where(eq(invoiceLineItems.id, existingStepLine.id));
        if (input.adjustmentAmount !== 0) {
          await tx.insert(invoiceLineItemOverrides).values({
            lineItemId: existingStepLine.id,
            originalPrice: priceEntry.price,
            newPrice: unitPrice,
            reason: "CORRECTION",
            note: `Step charge adjustment (${input.adjustmentAmount})`,
            changedById: actorUserId,
          });
        }
      }

      await recomputeInvoiceTotal(tx, invoice.id);
      return { success: true };
    });
  }

  /**
   * Adds a billable item to a DRAFT invoice for a visit.
   *
   * Price resolution:
   *   - Looks up visits.priceBookId → price_book_entries
   *   - If no entry found: blocked unless actor has billing:override_price
   * Concurrency safety:
   *   - SELECT ... FOR UPDATE on the invoice row
   *   - Totals always recomputed via SUM, never read-modify-write
   */
  async addLineItem(
    input: AddLineItemInput,
    {
      hasOverridePermission,
      actorUserId,
    }: { hasOverridePermission: boolean; actorUserId: string },
  ) {
    return await db.transaction(async (tx) => {
      // 1. Fetch the visit (need priceBookId)
      const [visit] = await tx
        .select({ id: visits.id, priceBookId: visits.priceBookId })
        .from(visits)
        .where(eq(visits.id, input.visitId))
        .limit(1);

      if (!visit) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Visit not found" });
      }

      // 2. Lock the invoice row (prevents concurrent total mutations)
      const invoice = await lockInvoiceRowByVisitId(tx, input.visitId);
      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found for this visit",
        });
      }

      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Cannot add items to an invoice with status "${invoice.status}". Only DRAFT invoices can be modified.`,
        });
      }

      // 3. Fetch and validate the billable item (must be active)
      const [bItem] = await tx
        .select()
        .from(billableItems)
        .where(
          and(
            eq(billableItems.id, input.billableItemId),
            eq(billableItems.isActive, true),
          ),
        )
        .limit(1);

      if (!bItem) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Billable item not found or is inactive",
        });
      }

      // 4. Validate the underlying service/product is also active
      if (bItem.serviceId) {
        const [svc] = await tx
          .select({ isActive: services.isActive })
          .from(services)
          .where(eq(services.id, bItem.serviceId))
          .limit(1);
        if (!svc?.isActive) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The service linked to this item is inactive",
          });
        }
      }
      if (bItem.productId) {
        const [prd] = await tx
          .select({ isActive: products.isActive })
          .from(products)
          .where(eq(products.id, bItem.productId))
          .limit(1);
        if (!prd?.isActive) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The product linked to this item is inactive",
          });
        }
      }

      // 5. Resolve price from price book
      let unitPrice = 0;
      let priceFound = false;

      if (visit.priceBookId) {
        const [pbEntry] = await tx
          .select({ price: priceBookEntries.price })
          .from(priceBookEntries)
          .where(
            and(
              eq(priceBookEntries.priceBookId, visit.priceBookId),
              eq(priceBookEntries.billableItemId, bItem.id),
            ),
          )
          .limit(1);

        if (pbEntry !== undefined) {
          unitPrice = pbEntry.price;
          priceFound = true;
        }
      }

      // 6. Missing price policy: block unless actor has override permission
      const isOverridden = !priceFound;
      if (isOverridden && !hasOverridePermission) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "No price found for this item in the patient's price book. You need the 'Override Price' permission to add it at a custom or zero price.",
        });
      }

      // 7. Resolve VAT (per-line, rounded per-line)
      let vatAmount = 0;
      let vatExempt = true; // default safe

      if (bItem.serviceId) {
        const [svc] = await tx
          .select({ vatExempt: services.vatExempt })
          .from(services)
          .where(eq(services.id, bItem.serviceId))
          .limit(1);
        vatExempt = svc?.vatExempt ?? true;
      } else if (bItem.productId) {
        const [prd] = await tx
          .select({ vatExempt: products.vatExempt })
          .from(products)
          .where(eq(products.id, bItem.productId))
          .limit(1);
        vatExempt = prd?.vatExempt ?? false;
      }

      if (!vatExempt) {
        const [defaultTax] = await tx
          .select({ rate: taxRates.rate })
          .from(taxRates)
          .where(and(eq(taxRates.isDefault, true), eq(taxRates.isActive, true)))
          .limit(1);
        if (defaultTax) {
          vatAmount = Math.round(
            (unitPrice * input.quantity * defaultTax.rate) / 100,
          );
        }
      }

      // 8. Resolve the department name for display
      const [dept] = await tx
        .select({ name: departments.name })
        .from(departments)
        .where(eq(departments.code, input.departmentCode))
        .limit(1);

      const subtotal = unitPrice * input.quantity;
      const total = subtotal + vatAmount;

      // 9. Insert the line item
      const [newLineItem] = await tx
        .insert(invoiceLineItems)
        .values({
          invoiceId: invoice.id,
          billableItemId: bItem.id,
          description: bItem.name,
          unitPrice,
          quantity: input.quantity,
          subtotal,
          vatAmount,
          total,
          isOverridden,
          departmentSource: dept?.name ?? input.departmentCode,
          departmentSourceCode: input.departmentCode,
          enteredById: actorUserId,
        })
        .returning();

      // 10. If price was overridden (no book entry), write an override audit log
      if (isOverridden && newLineItem) {
        await tx.insert(invoiceLineItemOverrides).values({
          lineItemId: newLineItem.id,
          originalPrice: 0,
          newPrice: unitPrice,
          reason: "OTHER",
          note: "Item not in price book — added with override permission",
          changedById: actorUserId,
        });
      }

      // 11. Recompute invoice total from SUM (not read-modify-write)
      await recomputeInvoiceTotal(tx, invoice.id);

      return newLineItem;
    });
  }

  async addManualLineItem(
    input: AddManualLineItemInput,
    { actorUserId }: { actorUserId: string },
  ) {
    return await db.transaction(async (tx) => {
      const invoice = await lockInvoiceRowByVisitId(tx, input.visitId);
      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found for this visit",
        });
      }
      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Cannot add items to an invoice with status "${invoice.status}". Only DRAFT invoices can be modified.`,
        });
      }

      const [dept] = await tx
        .select({ name: departments.name })
        .from(departments)
        .where(eq(departments.code, input.departmentCode))
        .limit(1);

      const subtotal = input.amount * input.quantity;
      const [newLineItem] = await tx
        .insert(invoiceLineItems)
        .values({
          invoiceId: invoice.id,
          isManual: true,
          enteredById: actorUserId,
          chargeNote: input.note,
          description: input.serviceName,
          unitPrice: input.amount,
          quantity: input.quantity,
          subtotal,
          vatAmount: 0,
          total: subtotal,
          isOverridden: true,
          departmentSource: dept?.name ?? input.departmentCode,
          departmentSourceCode: input.departmentCode,
        })
        .returning();

      await recomputeInvoiceTotal(tx, invoice.id);
      return newLineItem;
    });
  }

  async updateManualLineItem(
    input: UpdateManualLineItemInput,
    { actorUserId }: { actorUserId: string },
  ) {
    return await db.transaction(async (tx) => {
      const [lineItem] = await tx
        .select()
        .from(invoiceLineItems)
        .where(eq(invoiceLineItems.id, input.lineItemId))
        .limit(1);
      if (!lineItem) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Manual line item not found",
        });
      }
      if (!lineItem.isManual) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only manual line items can be edited from this flow",
        });
      }
      if (lineItem.departmentSourceCode !== input.departmentCode) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "You can only edit charges for your current department step",
        });
      }

      const invoice = await lockInvoiceRow(tx, lineItem.invoiceId);
      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found",
        });
      }
      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Cannot edit charges on a non-DRAFT invoice",
        });
      }

      const subtotal = input.amount * input.quantity;
      const [updated] = await tx
        .update(invoiceLineItems)
        .set({
          description: input.serviceName,
          unitPrice: input.amount,
          quantity: input.quantity,
          subtotal,
          vatAmount: 0,
          total: subtotal,
          chargeNote: input.note,
          enteredById: actorUserId,
        })
        .where(eq(invoiceLineItems.id, input.lineItemId))
        .returning();

      await recomputeInvoiceTotal(tx, lineItem.invoiceId);
      return updated;
    });
  }

  /**
   * Removes a line item from a DRAFT invoice.
   *
   * Own-line rule: billing:add_line_item → remove own dept's lines.
   * billing:edit_invoice → remove any line (cashier scope).
   */
  async removeLineItem(
    input: RemoveLineItemInput,
    { hasEditInvoicePermission }: { hasEditInvoicePermission: boolean },
  ) {
    return await db.transaction(async (tx) => {
      // 1. Fetch the line item
      const [lineItem] = await tx
        .select()
        .from(invoiceLineItems)
        .where(eq(invoiceLineItems.id, input.lineItemId))
        .limit(1);

      if (!lineItem) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Line item not found",
        });
      }

      // 2. Lock and validate the invoice
      const invoice = await lockInvoiceRow(tx, lineItem.invoiceId);
      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found",
        });
      }

      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Cannot modify a non-DRAFT invoice",
        });
      }

      // 3. Own-line permission check
      const isOwnLine = lineItem.departmentSourceCode === input.departmentCode;
      if (!isOwnLine && !hasEditInvoicePermission) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "You can only remove line items added by your own department. A cashier-level permission is required to remove items from other departments.",
        });
      }

      // 4. Delete the line item
      await tx
        .delete(invoiceLineItems)
        .where(eq(invoiceLineItems.id, input.lineItemId));

      // 5. Recompute invoice total
      await recomputeInvoiceTotal(tx, invoice.id);

      return { success: true };
    });
  }

  /**
   * Transitions a DRAFT invoice to ISSUED (cashier finalises the bill).
   * Insurance visits stay ISSUED until claim reconciled.
   */
  async issueInvoice(input: IssueInvoiceInput) {
    return await db.transaction(async (tx) => {
      const invoice = await lockInvoiceRow(tx, input.invoiceId);

      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found",
        });
      }

      if (invoice.status !== "DRAFT") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Invoice is already "${invoice.status}" — only DRAFT invoices can be issued`,
        });
      }

      const [updated] = await tx
        .update(invoices)
        .set({ status: "ISSUED", updatedAt: new Date() })
        .where(eq(invoices.id, input.invoiceId))
        .returning();

      return updated;
    });
  }

  /**
   * Records a payment against an ISSUED invoice.
   * Recomputes amountPaid from the payments table and marks PAID when fully covered.
   */
  async recordPayment(
    input: RecordPaymentInput,
    {
      collectedById,
      collectorRoleSnapshot,
    }: { collectedById: string; collectorRoleSnapshot: string },
  ) {
    return await db.transaction(async (tx) => {
      // Lock the invoice row
      const invoice = await lockInvoiceRow(tx, input.invoiceId);

      if (!invoice) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Invoice not found",
        });
      }

      if (invoice.status !== "ISSUED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `Cannot record a payment against an invoice with status "${invoice.status}"`,
        });
      }
      if (input.amount !== invoice.total_amount) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Payment must be collected once for the exact total invoice amount.",
        });
      }

      if (input.paymentMode === "INSURANCE") {
        const dbShapeResult = await tx.execute(sql`
          SELECT
            EXISTS (
              SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'public' AND table_name = 'payments'
                AND column_name = 'insurance_provider_id'
            ) AS payments_insurance_cols,
            EXISTS (
              SELECT 1 FROM information_schema.tables
              WHERE table_schema = 'public' AND table_name = 'insurance_claims'
            ) AS insurance_claims_table
        `);
        const shape = dbShapeResult.rows[0] as {
          payments_insurance_cols: boolean;
          insurance_claims_table: boolean;
        };
        if (!shape.payments_insurance_cols || !shape.insurance_claims_table) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Insurance billing tables are missing or incomplete. From the repo root run `bun run db:push` with DATABASE_SESSION_POOLER set (see apps/api/.env-template).",
          });
        }

        const providerId = input.insuranceProviderId!;
        const [prov] = await tx
          .select({ id: insuranceProviders.id })
          .from(insuranceProviders)
          .where(eq(insuranceProviders.id, providerId))
          .limit(1);
        if (!prov) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Insurance provider id ${providerId} does not exist in the database (foreign key would fail on payment insert). Add the provider under Settings → Insurance, or run \`bun run db:push\` if the schema is behind.`,
          });
        }
        const schemeId = input.insuranceProviderSchemeId;
        if (schemeId != null) {
          const [sch] = await tx
            .select({ id: insuranceProviderSchemes.id })
            .from(insuranceProviderSchemes)
            .where(
              and(
                eq(insuranceProviderSchemes.id, schemeId),
                eq(insuranceProviderSchemes.providerId, providerId),
              ),
            )
            .limit(1);
          if (!sch) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "The selected insurance scheme does not exist for that provider.",
            });
          }
        }
      }

      const [visitBranch] = await tx
        .select({
          branchCode: branches.code,
          branchName: branches.name,
        })
        .from(invoices)
        .innerJoin(visits, eq(invoices.visitId, visits.id))
        .leftJoin(branches, eq(visits.branchId, branches.id))
        .where(eq(invoices.id, input.invoiceId))
        .limit(1);

      const receiptNumber = generateReceiptNumber({
        hospitalName: "VISYX",
        branchCode: visitBranch?.branchCode,
        branchName: visitBranch?.branchName,
        invoiceId: input.invoiceId,
      });

      // Insert the payment record
      const [newPayment] = await tx
        .insert(payments)
        .values({
          invoiceId: input.invoiceId,
          amount: input.amount,
          paymentMode: input.paymentMode,
          receiptNumber,
          collectedById,
          collectorRoleSnapshot,
          externalReference: input.externalReference,
          notes: input.notes,
          insuranceProviderId:
            input.paymentMode === "INSURANCE"
              ? input.insuranceProviderId!
              : null,
          insuranceProviderSchemeId:
            input.paymentMode === "INSURANCE"
              ? (input.insuranceProviderSchemeId ?? null)
              : null,
        })
        .returning();

      // Recompute total paid from the payments table (not read-modify-write)
      const result = await tx.execute(
        sql`SELECT COALESCE(SUM(amount), 0)::int AS total_paid FROM payments WHERE invoice_id = ${input.invoiceId}::uuid`,
      );
      const totalPaid =
        (result.rows[0] as { total_paid: number } | undefined)?.total_paid ?? 0;

      const newStatus: "DRAFT" | "ISSUED" | "PAID" | "VOIDED" =
        totalPaid >= invoice.total_amount
          ? "PAID"
          : (invoice.status as "DRAFT" | "ISSUED");

      await tx
        .update(invoices)
        .set({
          amountPaid: totalPaid,
          status: newStatus,
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, input.invoiceId));

      if (input.paymentMode === "INSURANCE") {
        const [visitCtx] = await tx
          .select({
            branchId: visits.branchId,
            patientId: visits.patientId,
          })
          .from(invoices)
          .innerJoin(visits, eq(invoices.visitId, visits.id))
          .where(eq(invoices.id, input.invoiceId))
          .limit(1);

        if (!visitCtx) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Visit not found for insurance claim.",
          });
        }

        await tx
          .insert(insuranceClaims)
          .values({
            invoiceId: input.invoiceId,
            branchId: visitCtx.branchId,
            patientId: visitCtx.patientId,
            insuranceProviderId: input.insuranceProviderId!,
            insuranceProviderSchemeId: input.insuranceProviderSchemeId ?? null,
            expectedAmount: invoice.total_amount,
            amountReceived: 0,
            status: "PENDING",
          })
          .onConflictDoNothing({ target: insuranceClaims.invoiceId });
      }

      return { payment: newPayment, totalPaid, invoiceStatus: newStatus };
    });
  }
}

export const billingService = new BillingService();
