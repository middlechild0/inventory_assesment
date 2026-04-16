import { z } from "zod";

export const VisitIdSchema = z.string().uuid();

export const DepartmentCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(1)
  .regex(/^[A-Z0-9_]+$/);

export const GetVisitClinicalModelSchema = z.object({
  visitId: VisitIdSchema,
});

export const GetVisitSubmissionsSchema = z.object({
  visitId: VisitIdSchema,
});

export const GetVisitHistoryDetailsSchema = z.object({
  visitId: VisitIdSchema,
});

export const GetSubmissionSchema = z.object({
  visitId: VisitIdSchema,
  departmentCode: DepartmentCodeSchema,
});

export const SaveSubmissionSchema = z.object({
  visitId: VisitIdSchema,
  departmentCode: DepartmentCodeSchema,
  // Template-driven payload; shape validated by the template renderer layer.
  data: z.unknown(),
});
