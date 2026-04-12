import { TRPCError } from "@trpc/server";
import { db } from "@visyx/db/client";
import {
  insuranceClaims,
  insuranceProviders,
  insuranceRemittanceAllocations,
  insuranceRemittances,
  patients,
} from "@visyx/db/schema";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";

const DEFAULT_UNSETTLED_PAGE_SIZE = 25;
const MAX_UNSETTLED_PAGE_SIZE = 100;
/** Safety cap for CSV export (all unsettled rows). */
const MAX_UNSETTLED_EXPORT_ROWS = 100_000;

function utcMonthBounds(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return { start, end };
}

function unsettledClaimsWhere(
  branchId: number,
  insuranceProviderId?: number,
  /** When set, limits to claims with `created_at` in this UTC calendar month. */
  createdInMonth?: { year: number; month: number },
) {
  const parts = [
    eq(insuranceClaims.branchId, branchId),
    sql`${insuranceClaims.status} != 'SETTLED'`,
  ];
  if (insuranceProviderId != null) {
    parts.push(eq(insuranceClaims.insuranceProviderId, insuranceProviderId));
  }
  if (createdInMonth != null) {
    const { start, end } = utcMonthBounds(
      createdInMonth.year,
      createdInMonth.month,
    );
    parts.push(gte(insuranceClaims.createdAt, start));
    parts.push(lt(insuranceClaims.createdAt, end));
  }
  return and(...parts);
}

/** Claims opened in the UTC month that are fully settled (history for the period filter). */
function settledInMonthClaimsWhere(
  branchId: number,
  createdInMonth: { year: number; month: number },
  insuranceProviderId?: number,
) {
  const { start, end } = utcMonthBounds(
    createdInMonth.year,
    createdInMonth.month,
  );
  const parts = [
    eq(insuranceClaims.branchId, branchId),
    eq(insuranceClaims.status, "SETTLED"),
    gte(insuranceClaims.createdAt, start),
    lt(insuranceClaims.createdAt, end),
  ];
  if (insuranceProviderId != null) {
    parts.push(eq(insuranceClaims.insuranceProviderId, insuranceProviderId));
  }
  return and(...parts);
}

function claimStatusFromAmounts(expected: number, received: number) {
  if (received >= expected) return "SETTLED" as const;
  if (received > 0) return "PARTIALLY_RECEIVED" as const;
  return "PENDING" as const;
}

export const insuranceClaimsService = {
  async listProviderOptions() {
    return db
      .select({
        id: insuranceProviders.id,
        name: insuranceProviders.name,
      })
      .from(insuranceProviders)
      .where(eq(insuranceProviders.isActive, true))
      .orderBy(asc(insuranceProviders.name));
  },

  async getUnsettledClaimRows(
    branchId: number,
    options: {
      insuranceProviderId?: number;
      createdInMonth?: { year: number; month: number };
      limit: number;
      offset: number;
    },
  ) {
    const whereClause = unsettledClaimsWhere(
      branchId,
      options.insuranceProviderId,
      options.createdInMonth,
    );
    return db
      .select({
        id: insuranceClaims.id,
        patientId: insuranceClaims.patientId,
        expectedAmount: insuranceClaims.expectedAmount,
        amountReceived: insuranceClaims.amountReceived,
        balanceKes: sql<number>`(${insuranceClaims.expectedAmount} - ${insuranceClaims.amountReceived})::int`,
        status: insuranceClaims.status,
        providerId: insuranceClaims.insuranceProviderId,
        providerName: insuranceProviders.name,
        patientNumber: patients.patientNumber,
        nationalId: patients.nationalId,
        firstName: patients.firstName,
        lastName: patients.lastName,
        invoiceId: insuranceClaims.invoiceId,
        createdAt: insuranceClaims.createdAt,
      })
      .from(insuranceClaims)
      .innerJoin(
        insuranceProviders,
        eq(insuranceClaims.insuranceProviderId, insuranceProviders.id),
      )
      .innerJoin(patients, eq(insuranceClaims.patientId, patients.id))
      .where(whereClause)
      .orderBy(asc(insuranceClaims.createdAt))
      .limit(options.limit)
      .offset(options.offset);
  },

  async countUnsettledClaims(
    branchId: number,
    insuranceProviderId?: number,
    createdInMonth?: { year: number; month: number },
  ) {
    const [row] = await db
      .select({
        n: sql<number>`count(*)::int`,
      })
      .from(insuranceClaims)
      .where(
        unsettledClaimsWhere(branchId, insuranceProviderId, createdInMonth),
      );
    return row?.n ?? 0;
  },

  async getSettledInMonthClaimRows(
    branchId: number,
    createdInMonth: { year: number; month: number },
    options: {
      insuranceProviderId?: number;
      limit: number;
      offset: number;
    },
  ) {
    const whereClause = settledInMonthClaimsWhere(
      branchId,
      createdInMonth,
      options.insuranceProviderId,
    );
    return db
      .select({
        id: insuranceClaims.id,
        patientId: insuranceClaims.patientId,
        expectedAmount: insuranceClaims.expectedAmount,
        amountReceived: insuranceClaims.amountReceived,
        balanceKes: sql<number>`(${insuranceClaims.expectedAmount} - ${insuranceClaims.amountReceived})::int`,
        status: insuranceClaims.status,
        providerId: insuranceClaims.insuranceProviderId,
        providerName: insuranceProviders.name,
        patientNumber: patients.patientNumber,
        nationalId: patients.nationalId,
        firstName: patients.firstName,
        lastName: patients.lastName,
        invoiceId: insuranceClaims.invoiceId,
        createdAt: insuranceClaims.createdAt,
        updatedAt: insuranceClaims.updatedAt,
      })
      .from(insuranceClaims)
      .innerJoin(
        insuranceProviders,
        eq(insuranceClaims.insuranceProviderId, insuranceProviders.id),
      )
      .innerJoin(patients, eq(insuranceClaims.patientId, patients.id))
      .where(whereClause)
      .orderBy(desc(insuranceClaims.updatedAt))
      .limit(options.limit)
      .offset(options.offset);
  },

  async countSettledInMonthClaims(
    branchId: number,
    createdInMonth: { year: number; month: number },
    insuranceProviderId?: number,
  ) {
    const [row] = await db
      .select({
        n: sql<number>`count(*)::int`,
      })
      .from(insuranceClaims)
      .where(
        settledInMonthClaimsWhere(
          branchId,
          createdInMonth,
          insuranceProviderId,
        ),
      );
    return row?.n ?? 0;
  },

  /**
   * Full unsettled list for CSV/Excel — not paginated (capped at MAX_UNSETTLED_EXPORT_ROWS).
   */
  async exportUnsettledClaims(
    branchId: number,
    insuranceProviderId?: number,
    createdInMonth?: { year: number; month: number },
  ) {
    const total = await this.countUnsettledClaims(
      branchId,
      insuranceProviderId,
      createdInMonth,
    );
    if (total > MAX_UNSETTLED_EXPORT_ROWS) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Too many unsettled claims (${total}) to export at once. Contact support or filter by insurance provider.`,
      });
    }
    return this.getUnsettledClaimRows(branchId, {
      insuranceProviderId,
      createdInMonth,
      limit: MAX_UNSETTLED_EXPORT_ROWS,
      offset: 0,
    });
  },

  async getDashboard(
    branchId: number,
    options?: {
      page?: number;
      pageSize?: number;
      settledPage?: number;
      claimCreatedYear?: number;
      claimCreatedMonth?: number;
    },
  ) {
    const claimsWhere = eq(insuranceClaims.branchId, branchId);
    const page = Math.max(1, options?.page ?? 1);
    const pageSize = Math.min(
      Math.max(1, options?.pageSize ?? DEFAULT_UNSETTLED_PAGE_SIZE),
      MAX_UNSETTLED_PAGE_SIZE,
    );
    const offset = (page - 1) * pageSize;

    const settledPage = Math.max(1, options?.settledPage ?? 1);
    const settledOffset = (settledPage - 1) * pageSize;

    const createdInMonth =
      options?.claimCreatedYear != null && options?.claimCreatedMonth != null
        ? {
            year: options.claimCreatedYear,
            month: options.claimCreatedMonth,
          }
        : undefined;

    const unsettledTotal = await this.countUnsettledClaims(
      branchId,
      undefined,
      createdInMonth,
    );
    const unsettledClaims = await this.getUnsettledClaimRows(branchId, {
      createdInMonth,
      limit: pageSize,
      offset,
    });

    const settledTotal =
      createdInMonth == null
        ? 0
        : await this.countSettledInMonthClaims(
            branchId,
            createdInMonth,
            undefined,
          );

    const settledClaims =
      createdInMonth == null
        ? []
        : await this.getSettledInMonthClaimRows(branchId, createdInMonth, {
            limit: pageSize,
            offset: settledOffset,
          });

    const [pendingAgg] = await db
      .select({
        openCount: sql<number>`count(*)::int`,
        outstanding: sql<number>`coalesce(sum(${insuranceClaims.expectedAmount} - ${insuranceClaims.amountReceived}), 0)::int`,
      })
      .from(insuranceClaims)
      .where(
        and(claimsWhere, sql`${insuranceClaims.status} != 'SETTLED'`),
      );

    const [receivedAgg] = await db
      .select({
        total: sql<number>`coalesce(sum(${insuranceClaims.amountReceived}), 0)::int`,
      })
      .from(insuranceClaims)
      .where(claimsWhere);

    const byProvider = await db
      .select({
        providerId: insuranceClaims.insuranceProviderId,
        name: insuranceProviders.name,
        outstanding: sql<number>`coalesce(sum(${insuranceClaims.expectedAmount} - ${insuranceClaims.amountReceived}), 0)::int`,
        claimCount: sql<number>`count(*)::int`,
      })
      .from(insuranceClaims)
      .innerJoin(
        insuranceProviders,
        eq(insuranceClaims.insuranceProviderId, insuranceProviders.id),
      )
      .where(
        and(claimsWhere, sql`${insuranceClaims.status} != 'SETTLED'`),
      )
      .groupBy(insuranceClaims.insuranceProviderId, insuranceProviders.name);

    const providers = await this.listProviderOptions();

    return {
      kpis: {
        outstandingKes: pendingAgg?.outstanding ?? 0,
        openClaimsCount: pendingAgg?.openCount ?? 0,
        receivedToDateKes: receivedAgg?.total ?? 0,
      },
      byProvider,
      unsettledClaims,
      unsettledTotal,
      unsettledPage: page,
      unsettledPageSize: pageSize,
      settledClaims,
      settledTotal,
      settledPage: createdInMonth != null ? settledPage : 1,
      settledPageSize: pageSize,
      providers,
      listFilter:
        createdInMonth != null
          ? {
              year: createdInMonth.year,
              month: createdInMonth.month,
            }
          : null,
    };
  },

  async recordRemittance(input: {
    branchId: number;
    insuranceProviderId: number;
    amount: number;
    referenceNumber: string;
    notes?: string;
    recordedById: string;
  }) {
    if (input.amount <= 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Remittance amount must be positive.",
      });
    }

    return await db.transaction(async (tx) => {
      const [rem] = await tx
        .insert(insuranceRemittances)
        .values({
          branchId: input.branchId,
          insuranceProviderId: input.insuranceProviderId,
          amount: input.amount,
          referenceNumber: input.referenceNumber.trim(),
          notes: input.notes?.trim() || null,
          recordedById: input.recordedById,
        })
        .returning();

      if (!rem) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to record remittance.",
        });
      }

      let pool = input.amount;
      const allocations: { claimId: string; amount: number }[] = [];

      const pendingClaims = await tx
        .select()
        .from(insuranceClaims)
        .where(
          and(
            eq(insuranceClaims.branchId, input.branchId),
            eq(
              insuranceClaims.insuranceProviderId,
              input.insuranceProviderId,
            ),
            sql`${insuranceClaims.status} != 'SETTLED'`,
          ),
        )
        .orderBy(asc(insuranceClaims.createdAt));

      for (const c of pendingClaims) {
        if (pool <= 0) break;
        const outstanding = c.expectedAmount - c.amountReceived;
        if (outstanding <= 0) continue;
        const alloc = Math.min(pool, outstanding);
        pool -= alloc;

        await tx.insert(insuranceRemittanceAllocations).values({
          remittanceId: rem.id,
          claimId: c.id,
          amount: alloc,
        });

        const newReceived = c.amountReceived + alloc;
        const status = claimStatusFromAmounts(c.expectedAmount, newReceived);
        await tx
          .update(insuranceClaims)
          .set({
            amountReceived: newReceived,
            status,
            updatedAt: new Date(),
          })
          .where(eq(insuranceClaims.id, c.id));

        allocations.push({ claimId: c.id, amount: alloc });
      }

      return {
        remittanceId: rem.id,
        unallocatedKes: pool,
        allocations,
      };
    });
  },

  /**
   * Apply insurer payment to a single claim from the dashboard (user selected the claim row).
   * Creates a remittance row for the outstanding balance and allocates it only to this claim.
   */
  async settleOneClaim(input: {
    branchId: number;
    claimId: string;
    referenceNumber?: string;
    notes?: string;
    recordedById: string;
  }) {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ claim: insuranceClaims })
        .from(insuranceClaims)
        .where(
          and(
            eq(insuranceClaims.id, input.claimId),
            eq(insuranceClaims.branchId, input.branchId),
          ),
        )
        .limit(1);

      if (!row) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Claim not found for this branch.",
        });
      }

      const { claim } = row;
      if (claim.status === "SETTLED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This claim is already settled.",
        });
      }

      const outstanding = claim.expectedAmount - claim.amountReceived;
      if (outstanding <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Nothing left to receive for this claim.",
        });
      }

      const referenceNumber =
        input.referenceNumber?.trim() || `SETTLE-${input.claimId}`;

      const [rem] = await tx
        .insert(insuranceRemittances)
        .values({
          branchId: input.branchId,
          insuranceProviderId: claim.insuranceProviderId,
          amount: outstanding,
          referenceNumber,
          notes:
            input.notes?.trim() ||
            "Single-claim settlement (confirmed in dashboard).",
          recordedById: input.recordedById,
        })
        .returning();

      if (!rem) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to record remittance.",
        });
      }

      await tx.insert(insuranceRemittanceAllocations).values({
        remittanceId: rem.id,
        claimId: claim.id,
        amount: outstanding,
      });

      const newReceived = claim.amountReceived + outstanding;
      const status = claimStatusFromAmounts(claim.expectedAmount, newReceived);
      await tx
        .update(insuranceClaims)
        .set({
          amountReceived: newReceived,
          status,
          updatedAt: new Date(),
        })
        .where(eq(insuranceClaims.id, claim.id));

      return { remittanceId: rem.id, amountAppliedKes: outstanding, status };
    });
  },
};
