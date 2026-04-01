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
    const [saved] = await db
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

    return saved;
  }
}

export const clinicalService = new ClinicalService();
