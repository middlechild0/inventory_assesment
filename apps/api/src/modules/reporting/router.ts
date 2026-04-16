import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../../trpc/init";
import { hasAnyPermission } from "../../trpc/middleware/withPermission";
import { reportingService } from "./service";

/** Any of these can open Reporting; the dashboard role is derived from permissions. */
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

const monthInput = z.object({
  branchId: z.number().int().positive(),
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12),
});

const dayEndInput = z.object({
  branchId: z.number().int().positive(),
});

function resolveReportingAccess(ctx: {
  isSuperuser: boolean;
  isStaffAdmin: boolean;
  permissionKeys: string[];
}) {
  const elevated = ctx.isSuperuser || ctx.isStaffAdmin;
  const keys = ctx.permissionKeys;
  const has = (p: string) => elevated || keys.includes(p);

  let role: "admin" | "reception" | "doctor" | "clinical" | "summary";

  const staffClinicalActivityRole =
    has("clinical:create_consultation") ||
    (has("billing:add_line_item") && has("clinical:view_consultations"));

  if (elevated) {
    role = "admin";
  } else if (staffClinicalActivityRole) {
    role = "doctor";
  } else if (has("queue:view")) {
    role = "reception";
  } else if (has("clinical:view_consultations")) {
    role = "clinical";
  } else if (
    has("patients:view_kpis") ||
    has("accounting:view_dashboard") ||
    has("clinical:view_prescriptions")
  ) {
    role = "summary";
  } else {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "No reporting access for this account.",
    });
  }

  const canViewFinancial = elevated || has("accounting:view_dashboard");
  const summaryIncludes =
    role === "summary"
      ? {
          patient: has("patients:view_kpis"),
          financial: has("accounting:view_dashboard"),
          prescriptions: has("clinical:view_prescriptions"),
        }
      : undefined;

  return { role, canViewFinancial, summaryIncludes };
}

export const reportingRouter = router({
  /**
   * One payload per session: 3–4 KPIs + a single patient list for the user’s effective role.
   */
  getDashboard: protectedProcedure
    .use(hasAnyPermission([...REPORTING_ACCESS]))
    .input(monthInput)
    .query(({ ctx, input }) => {
      const access = resolveReportingAccess(ctx);

      return reportingService.getDashboard({
        branchId: input.branchId,
        year: input.year,
        month: input.month,
        role: access.role,
        doctorUserId: ctx.authUserId!,
        canViewFinancial: access.canViewFinancial,
        summaryIncludes: access.summaryIncludes,
      });
    }),

  exportDayEnd: protectedProcedure
    .use(hasAnyPermission([...REPORTING_ACCESS]))
    .input(dayEndInput)
    .query(({ ctx, input }) => {
      const access = resolveReportingAccess(ctx);
      return reportingService.getDayEndExport({
        branchId: input.branchId,
        role: access.role,
        doctorUserId: ctx.authUserId!,
        canViewFinancial: access.canViewFinancial,
        summaryIncludes: access.summaryIncludes,
      });
    }),
});
