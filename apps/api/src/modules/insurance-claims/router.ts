import { z } from "zod";
import { protectedProcedure, router } from "../../trpc/init";
import {
  hasAnyPermission,
  hasPermission,
} from "../../trpc/middleware/withPermission";
import { insuranceClaimsService } from "./service";

const getDashboardInput = z
  .object({
    branchId: z.number().int().positive(),
    page: z.number().int().min(1).default(1),
    /** Pagination for the "settled this period" table (same month filter as unsettled). */
    settledPage: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(100).default(25),
    claimCreatedYear: z.number().int().min(2000).max(2100).optional(),
    claimCreatedMonth: z.number().int().min(1).max(12).optional(),
  })
  .refine(
    (v) =>
      (v.claimCreatedYear === undefined &&
        v.claimCreatedMonth === undefined) ||
      (v.claimCreatedYear !== undefined && v.claimCreatedMonth !== undefined),
    { message: "Provide both claim created year and month, or neither." },
  );

const exportUnsettledInput = z
  .object({
    branchId: z.number().int().positive(),
    insuranceProviderId: z.number().int().positive().optional(),
    claimCreatedYear: z.number().int().min(2000).max(2100).optional(),
    claimCreatedMonth: z.number().int().min(1).max(12).optional(),
  })
  .refine(
    (v) =>
      (v.claimCreatedYear === undefined &&
        v.claimCreatedMonth === undefined) ||
      (v.claimCreatedYear !== undefined && v.claimCreatedMonth !== undefined),
    { message: "Provide both claim created year and month, or neither." },
  );

const recordRemittanceInput = z.object({
  branchId: z.number().int().positive(),
  insuranceProviderId: z.number().int().positive(),
  amount: z.number().int().positive(),
  referenceNumber: z.string().trim().min(1).max(255),
  notes: z.string().trim().max(2000).optional(),
});

const settleOneClaimInput = z.object({
  branchId: z.number().int().positive(),
  claimId: z.string().uuid(),
  referenceNumber: z.string().trim().max(255).optional(),
  notes: z.string().trim().max(2000).optional(),
});

export const insuranceClaimsRouter = router({
  listProviderOptions: protectedProcedure
    .use(
      hasAnyPermission([
        "billing:view_insurance_claims",
        "billing:record_payment",
      ]),
    )
    .query(() => insuranceClaimsService.listProviderOptions()),

  getDashboard: protectedProcedure
    .use(hasPermission("billing:view_insurance_claims"))
    .input(getDashboardInput)
    .query(({ input }) =>
      insuranceClaimsService.getDashboard(input.branchId, {
        page: input.page,
        settledPage: input.settledPage,
        pageSize: input.pageSize,
        claimCreatedYear: input.claimCreatedYear,
        claimCreatedMonth: input.claimCreatedMonth,
      }),
    ),

  exportUnsettledClaims: protectedProcedure
    .use(hasPermission("billing:view_insurance_claims"))
    .input(exportUnsettledInput)
    .query(({ input }) =>
      insuranceClaimsService.exportUnsettledClaims(
        input.branchId,
        input.insuranceProviderId,
        input.claimCreatedYear != null && input.claimCreatedMonth != null
          ? {
              year: input.claimCreatedYear,
              month: input.claimCreatedMonth,
            }
          : undefined,
      ),
    ),

  recordRemittance: protectedProcedure
    .use(hasPermission("billing:update_claim_status"))
    .input(recordRemittanceInput)
    .mutation(({ input, ctx }) =>
      insuranceClaimsService.recordRemittance({
        ...input,
        recordedById: ctx.authUserId!,
      }),
    ),

  settleOneClaim: protectedProcedure
    .use(hasPermission("billing:update_claim_status"))
    .input(settleOneClaimInput)
    .mutation(({ input, ctx }) =>
      insuranceClaimsService.settleOneClaim({
        ...input,
        recordedById: ctx.authUserId!,
      }),
    ),
});
