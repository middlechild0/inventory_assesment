import { TRPCError } from "@trpc/server";
import { db } from "@visyx/db/client";
import {
  clinicalSubmissions,
  clinicalTemplates,
  departments,
  visits,
  visitTypes,
} from "@visyx/db/schema";
import { and, eq, inArray } from "drizzle-orm";

type ClinicalTemplate = typeof clinicalTemplates.$inferSelect;

type VisitClinicalModel = {
  visit: {
    id: string;
    patientId: string;
    ticketNumber: string | null;
    registeredAt: Date | null;
    status: string | null;
    priority: string | null;
    currentDepartmentCode: string;
    visitTypeId: number;
    workflowSteps: string[];
  };
  steps: Array<{
    departmentCode: string;
    template: ClinicalTemplate | null;
  }>;
  currentStepIndex: number;
};

export class ClinicalService {
  async getVisitClinicalModel(input: { visitId: string }) {
    const [visitRow] = await db
      .select({
        id: visits.id,
        patientId: visits.patientId,
        ticketNumber: visits.ticketNumber,
        registeredAt: visits.registeredAt,
        status: visits.status,
        priority: visits.priority,
        visitTypeId: visits.visitTypeId,
        currentDepartmentCode: departments.code,
        workflowSteps: visitTypes.workflowSteps,
      })
      .from(visits)
      .innerJoin(departments, eq(visits.currentDepartmentId, departments.id))
      .innerJoin(visitTypes, eq(visits.visitTypeId, visitTypes.id))
      .where(eq(visits.id, input.visitId))
      .limit(1);

    if (!visitRow) return null;

    const workflowSteps = (visitRow.workflowSteps ?? []) as string[];
    const currentStepIndex = workflowSteps.indexOf(
      visitRow.currentDepartmentCode,
    );

    // Fetch templates for workflow steps in one query.
    // This must be resilient: during early migrations/seed runs, the
    // `clinical_templates` table might not exist or might be empty.
    let templates: ClinicalTemplate[] = [];
    try {
      templates = await db
        .select()
        .from(clinicalTemplates)
        .where(inArray(clinicalTemplates.departmentCode, workflowSteps));
    } catch (err) {
      console.error(
        "[clinical.getVisitClinicalModel] Failed to load clinical templates:",
        err,
      );
      templates = [];
    }

    const templateMap = new Map(templates.map((t) => [t.departmentCode, t]));

    const steps = workflowSteps.map((departmentCode) => {
      const template = templateMap.get(departmentCode) ?? null;
      return { departmentCode, template };
    });

    return {
      visit: {
        id: visitRow.id,
        patientId: visitRow.patientId,
        ticketNumber: visitRow.ticketNumber,
        registeredAt: visitRow.registeredAt,
        status: visitRow.status,
        priority: visitRow.priority,
        currentDepartmentCode: visitRow.currentDepartmentCode,
        visitTypeId: visitRow.visitTypeId,
        workflowSteps,
      },
      steps,
      currentStepIndex,
    } satisfies VisitClinicalModel;
  }

  async getSubmission(input: { visitId: string; departmentCode: string }) {
    const [row] = await db
      .select({
        id: clinicalSubmissions.id,
        data: clinicalSubmissions.data,
        departmentCode: clinicalSubmissions.departmentCode,
        visitId: clinicalSubmissions.visitId,
        submittedById: clinicalSubmissions.submittedById,
        createdAt: clinicalSubmissions.createdAt,
        updatedAt: clinicalSubmissions.updatedAt,
      })
      .from(clinicalSubmissions)
      .where(
        and(
          eq(clinicalSubmissions.visitId, input.visitId),
          eq(clinicalSubmissions.departmentCode, input.departmentCode),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async getVisitSubmissions(input: { visitId: string }) {
    return db
      .select({
        id: clinicalSubmissions.id,
        data: clinicalSubmissions.data,
        departmentCode: clinicalSubmissions.departmentCode,
        visitId: clinicalSubmissions.visitId,
        submittedById: clinicalSubmissions.submittedById,
        createdAt: clinicalSubmissions.createdAt,
        updatedAt: clinicalSubmissions.updatedAt,
      })
      .from(clinicalSubmissions)
      .where(eq(clinicalSubmissions.visitId, input.visitId))
      .orderBy(clinicalSubmissions.updatedAt);
  }

  async saveSubmission(
    input: {
      visitId: string;
      departmentCode: string;
      data: unknown;
    },
    submittedById: string,
  ) {
    return await db.transaction(async (tx) => {
      const [visitRow] = await tx
        .select({
          id: visits.id,
          workflowSteps: visitTypes.workflowSteps,
        })
        .from(visits)
        .innerJoin(visitTypes, eq(visits.visitTypeId, visitTypes.id))
        .where(eq(visits.id, input.visitId))
        .limit(1);

      if (!visitRow) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Visit not found",
        });
      }

      const workflowSteps = (visitRow.workflowSteps ?? []) as string[];
      const stepIndex = workflowSteps.indexOf(input.departmentCode);
      if (stepIndex === -1) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${input.departmentCode} is not part of this visit's workflow.`,
        });
      }

      const priorCodes = workflowSteps.slice(0, stepIndex);
      if (priorCodes.length > 0) {
        const existing = await tx
          .select({
            departmentCode: clinicalSubmissions.departmentCode,
          })
          .from(clinicalSubmissions)
          .where(
            and(
              eq(clinicalSubmissions.visitId, input.visitId),
              inArray(clinicalSubmissions.departmentCode, priorCodes),
            ),
          );
        const savedCodes = new Set(existing.map((r) => r.departmentCode));
        for (const code of priorCodes) {
          if (!savedCodes.has(code)) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "Save earlier workflow steps in order before saving this step.",
            });
          }
        }
      }

      const [saved] = await tx
        .insert(clinicalSubmissions)
        .values({
          visitId: input.visitId,
          departmentCode: input.departmentCode,
          data: input.data as any,
          submittedById,
        })
        .onConflictDoUpdate({
          target: [
            clinicalSubmissions.visitId,
            clinicalSubmissions.departmentCode,
          ],
          set: {
            data: input.data as any,
            submittedById,
            updatedAt: new Date(),
          },
        })
        .returning();

      if (stepIndex === workflowSteps.length - 1 && workflowSteps.length > 0) {
        await tx
          .update(visits)
          .set({
            status: "DONE",
            completedAt: new Date(),
          })
          .where(eq(visits.id, input.visitId));
      }

      return saved;
    });
  }
}

export const clinicalService = new ClinicalService();
