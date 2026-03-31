import { z } from "zod";

export const GetDepartmentPoolSchema = z.object({
  branchId: z.number().int().positive(),
  departmentCode: z.string(),
});

export const StartVisitSchema = z
  .object({
    patientId: z.string().uuid(),
    branchId: z.number().int().positive(),
    visitTypeId: z.number().int().positive(),
    priority: z.enum(["NORMAL", "URGENT"]).default("NORMAL"),
    payerType: z.enum(["CASH", "INSURANCE", "CORPORATE"]).default("CASH"),
    insuranceProviderId: z.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.payerType === "INSURANCE" && !data.insuranceProviderId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["insuranceProviderId"],
        message: "Insurance provider is required for insurance visits",
      });
    }
  });

export const UpdateVisitStatusSchema = z.object({
  visitId: z.string().uuid(),
});

export const TransferPatientSchema = z.object({
  visitId: z.string().uuid(),
  targetDepartmentId: z.number().int().positive(),
});

export const GetVisitContextSchema = z.object({
  visitId: z.string().uuid(),
});

export const VisitContextSchema = z.object({
  patientId: z.string().uuid(),
  registeredAt: z.date().nullable(),
  ticketNumber: z.string().nullable(),
  branchId: z.number().int().positive(),
  status: z.string(),
  priority: z.enum(["NORMAL", "URGENT"]).nullable(),
  visitTypeId: z.number().int().positive(),
  currentDepartmentId: z.number().int().positive(),
  currentDepartmentCode: z.string(),
  workflowSteps: z.array(z.string()).nullable(),
});

export type GetDepartmentPoolInput = z.infer<typeof GetDepartmentPoolSchema>;
export type StartVisitInput = z.infer<typeof StartVisitSchema>;
export type UpdateVisitStatusInput = z.infer<typeof UpdateVisitStatusSchema>;
export type TransferPatientInput = z.infer<typeof TransferPatientSchema>;
export type GetVisitContextInput = z.infer<typeof GetVisitContextSchema>;
