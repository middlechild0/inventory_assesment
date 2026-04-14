import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../../trpc/init";
import { withAuditLog } from "../../trpc/middleware/withAudit";
import {
  canSaveClinicalDepartmentStep,
  hasPermission,
} from "../../trpc/middleware/withPermission";
import {
  GetSubmissionSchema,
  GetVisitClinicalModelSchema,
  GetVisitHistoryDetailsSchema,
  GetVisitSubmissionsSchema,
  SaveSubmissionSchema,
} from "./schemas";
import { clinicalService } from "./service";

export const clinicalRouter = router({
  getVisitClinicalModel: protectedProcedure
    .input(GetVisitClinicalModelSchema)
    .use(hasPermission("clinical:view_consultations"))
    .query(async ({ input }) => {
      const model = await clinicalService.getVisitClinicalModel(input);
      if (!model) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Visit not found for clinical capture",
        });
      }
      return model;
    }),

  getSubmission: protectedProcedure
    .input(GetSubmissionSchema)
    .use(hasPermission("clinical:view_consultations"))
    .query(async ({ input }) => {
      return clinicalService.getSubmission(input);
    }),

  getVisitSubmissions: protectedProcedure
    .input(GetVisitSubmissionsSchema)
    .use(hasPermission("clinical:view_consultations"))
    .query(async ({ input }) => {
      return clinicalService.getVisitSubmissions(input);
    }),

  getVisitHistoryDetails: protectedProcedure
    .input(GetVisitHistoryDetailsSchema)
    .use(hasPermission("clinical:view_consultations"))
    .query(async ({ input }) => {
      return clinicalService.getVisitHistoryDetails(input);
    }),

  saveSubmission: protectedProcedure
    .input(SaveSubmissionSchema)
    .use(canSaveClinicalDepartmentStep())
    .use(
      withAuditLog(
        "clinical:save_submission",
        "clinical_submission",
        (input) => `${input.visitId}:${input.departmentCode}`,
      ),
    )
    .mutation(async ({ input, ctx }) => {
      if (!ctx.authUserId) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Not authenticated",
        });
      }
      return clinicalService.saveSubmission(input, ctx.authUserId);
    }),
});
