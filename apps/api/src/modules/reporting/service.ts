import { db } from "@visyx/db/client";
import {
  clinicalSubmissions,
  consultations,
  invoices,
  opticalPrescriptions,
  patients,
  payments,
  userProfiles,
  visits,
} from "@visyx/db/schema";
import { and, desc, eq, gte, isNotNull, lt, or, sql } from "drizzle-orm";
import { patientService } from "../patients/service";

export type ReportingKpis = {
  patient?: {
    totalPatients: number;
    activePatients: number;
    newRegistrationsMonth: number;
  };
  clinical?: {
    consultationsToday?: number;
    prescriptionsToday?: number;
  };
  queue?: {
    waitingVisits: number;
    inProgressVisits: number;
    onHoldVisits: number;
  };
  financial?: {
    /** Sum of payment amounts collected today (same units as `invoices` / `payments` in DB). */
    paymentsCollectedToday: number;
    /** Outstanding balance on issued invoices (total − paid) for this branch. */
    outstandingInvoiceBalance: number;
  };
};

export type ReportingKpisInput = {
  branchId: number;
  includePatient: boolean;
  includeClinicalConsultations: boolean;
  includeClinicalPrescriptions: boolean;
  includeQueue: boolean;
  includeFinancial: boolean;
};

export type DoctorMonthlyActivityRow = {
  /** `clinical_submissions.id` — who saved this step is `submitted_by_id` on that row. */
  submissionId: string;
  visitId: string;
  ticketNumber: string;
  patientId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  attendedAt: Date;
  visitQueueStatus: string;
  departmentCode: string;
};

export type DoctorMonthlyActivity = {
  /** Distinct patients where you saved at least one workflow step this month (branch-scoped). */
  distinctPatientsInMonth: number;
  /** Workflow form saves you recorded this month (visit may appear more than once). */
  clinicalStepsInMonth: number;
  /** Distinct visits where you saved at least one step this month. */
  distinctVisitsInMonth: number;
  /** Distinct workflow department codes (e.g. TRIAGE, CONSULTATION) you touched. */
  distinctDepartmentsInMonth: number;
  rows: DoctorMonthlyActivityRow[];
};

export type CheckedInVisitRow = {
  visitId: string;
  ticketNumber: string;
  status: string;
  registeredAt: Date;
  patientId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
};

export type CheckedInVisitsReport = {
  visitsRegisteredThisMonth: number;
  rows: CheckedInVisitRow[];
};

export type BranchTreatedConsultationRow = {
  consultationId: string;
  visitId: string;
  ticketNumber: string;
  patientId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  attendedAt: Date;
  visitQueueStatus: string;
  treatingDoctorName: string | null;
  invoiceTotal: number | null;
  invoiceAmountPaid: number | null;
  invoiceStatus: "DRAFT" | "ISSUED" | "PAID" | "VOIDED" | null;
};

export type BranchTreatedConsultationsReport = {
  consultationsThisMonth: number;
  distinctPatientsThisMonth: number;
  rows: BranchTreatedConsultationRow[];
};

function utcMonthBounds(year: number, month: number) {
  const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return { start, end };
}

export type ReportingDashboardRole =
  | "admin"
  | "reception"
  | "doctor"
  | "clinical"
  | "summary";

export type ReportingDashboardKpi = {
  label: string;
  value: number;
  /** How to format the value in the UI */
  unit?: "money" | "count";
  /** Optional short line under the figure (e.g. clinical activity hints). */
  hint?: string;
};

/** Visit queue position (same as `visits.status`). */
export type ReportingQueueStatus =
  | "WAITING"
  | "IN_PROGRESS"
  | "DONE"
  | "ON_HOLD";

/** Billing / collection state for reporting badges. */
export type ReportingPaymentBadge =
  | "none"
  | "draft"
  | "partial"
  | "paid"
  | "voided"
  | "unpaid";

export type InvoiceMoneySnapshot = {
  invoiceTotal: number;
  amountPaid: number;
  invoiceStatus: "DRAFT" | "ISSUED" | "PAID" | "VOIDED" | null;
};

function invoiceSnapshotFromValues(
  total: number | null | undefined,
  paid: number | null | undefined,
  status: string | null | undefined,
): InvoiceMoneySnapshot | null {
  if (total == null) return null;
  return {
    invoiceTotal: total,
    amountPaid: paid ?? 0,
    invoiceStatus: (status as InvoiceMoneySnapshot["invoiceStatus"]) ?? null,
  };
}

/** Prefer invoice fields; fold in payments collected in the reporting window when invoice is draft/zero. */
function invoiceSnapshotMergingPayments(
  total: number | null | undefined,
  paid: number | null | undefined,
  status: string | null | undefined,
  paymentsInWindow: number,
): InvoiceMoneySnapshot | null {
  if (status === "VOIDED") {
    return invoiceSnapshotFromValues(total, paid, status);
  }
  const win = paymentsInWindow ?? 0;
  const invPaid = paid ?? 0;
  const displayPaid = Math.max(invPaid, win);
  let displayTotal = total;
  if (displayTotal == null || displayTotal === 0) {
    if (displayPaid > 0) {
      displayTotal = displayPaid;
    }
  }
  if (displayTotal == null && displayPaid === 0) {
    return null;
  }
  return {
    invoiceTotal: displayTotal ?? 0,
    amountPaid: displayPaid,
    invoiceStatus: (status as InvoiceMoneySnapshot["invoiceStatus"]) ?? null,
  };
}

function toReportingQueueStatus(value: string): ReportingQueueStatus {
  if (
    value === "WAITING" ||
    value === "IN_PROGRESS" ||
    value === "DONE" ||
    value === "ON_HOLD"
  ) {
    return value;
  }
  return "WAITING";
}

function derivePaymentStatus(
  inv: InvoiceMoneySnapshot | null,
): ReportingPaymentBadge {
  if (!inv) return "none";
  if (inv.invoiceStatus === "VOIDED") return "voided";
  if (inv.invoiceTotal > 0 && inv.amountPaid >= inv.invoiceTotal) {
    return "paid";
  }
  if (inv.invoiceStatus === "DRAFT") return "draft";
  if (inv.invoiceStatus === "PAID") return "paid";
  if (inv.amountPaid > 0) return "partial";
  return "unpaid";
}

export type ReportingDashboardRow = {
  id: string;
  patientId: string;
  patientNumber: string;
  firstName: string;
  lastName: string;
  ticketNumber: string;
  occurredAt: Date;
  /** Visit queue state (waiting room / workflow). */
  queueStatus: ReportingQueueStatus;
  /** Invoice / collection state for payment badges. */
  paymentStatus: ReportingPaymentBadge;
  /** Extra context (e.g. doctor name); queue/payment use structured fields. */
  detail: string;
  /** Present when `showMoney` is true (not for reception). */
  invoice?: InvoiceMoneySnapshot | null;
};

export type ReportingDashboard = {
  role: ReportingDashboardRole;
  title: string;
  description: string;
  /** When true, rows include invoice totals and KPI values may use `unit: money`. */
  showMoney: boolean;
  /**
   * When false, the UI hides the Payment status column (doctor / clinical activity
   * without billing context). Defaults to true when omitted.
   */
  showPaymentStatusColumn?: boolean;
  kpis: ReportingDashboardKpi[];
  rows: ReportingDashboardRow[];
};

export type ReportingDayEndExport = {
  generatedAt: Date;
  showMoney: boolean;
  showPaymentStatusColumn?: boolean;
  rows: ReportingDashboardRow[];
};

export class ReportingService {
  async getKpis(input: ReportingKpisInput): Promise<ReportingKpis> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const result: ReportingKpis = {};

    const tasks: Promise<void>[] = [];

    if (input.includePatient) {
      tasks.push(
        (async () => {
          result.patient = await patientService.getKpis(input.branchId);
        })(),
      );
    }

    if (
      input.includeClinicalConsultations ||
      input.includeClinicalPrescriptions
    ) {
      tasks.push(
        (async () => {
          const clinical: NonNullable<ReportingKpis["clinical"]> = {};

          if (input.includeClinicalConsultations) {
            const [row] = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(consultations)
              .innerJoin(visits, eq(visits.id, consultations.visitId))
              .where(
                and(
                  eq(visits.branchId, input.branchId),
                  gte(consultations.createdAt, startOfToday),
                ),
              );
            clinical.consultationsToday = row?.count ?? 0;
          }

          if (input.includeClinicalPrescriptions) {
            const [row] = await db
              .select({ count: sql<number>`count(*)::int` })
              .from(opticalPrescriptions)
              .innerJoin(visits, eq(visits.id, opticalPrescriptions.visitId))
              .where(
                and(
                  eq(visits.branchId, input.branchId),
                  gte(opticalPrescriptions.createdAt, startOfToday),
                ),
              );
            clinical.prescriptionsToday = row?.count ?? 0;
          }

          result.clinical = clinical;
        })(),
      );
    }

    if (input.includeQueue) {
      tasks.push(
        (async () => {
          const [waitingRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(visits)
            .where(
              and(
                eq(visits.branchId, input.branchId),
                eq(visits.status, "WAITING"),
              ),
            );

          const [inProgressRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(visits)
            .where(
              and(
                eq(visits.branchId, input.branchId),
                eq(visits.status, "IN_PROGRESS"),
              ),
            );

          const [onHoldRow] = await db
            .select({ count: sql<number>`count(*)::int` })
            .from(visits)
            .where(
              and(
                eq(visits.branchId, input.branchId),
                eq(visits.status, "ON_HOLD"),
              ),
            );

          result.queue = {
            waitingVisits: waitingRow?.count ?? 0,
            inProgressVisits: inProgressRow?.count ?? 0,
            onHoldVisits: onHoldRow?.count ?? 0,
          };
        })(),
      );
    }

    if (input.includeFinancial) {
      tasks.push(
        (async () => {
          const [paidRow] = await db
            .select({
              total: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
            })
            .from(payments)
            .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
            .innerJoin(visits, eq(visits.id, invoices.visitId))
            .where(
              and(
                eq(visits.branchId, input.branchId),
                gte(payments.collectedAt, startOfToday),
              ),
            );

          const [outstandingRow] = await db
            .select({
              total: sql<number>`coalesce(sum(${invoices.totalAmount} - ${invoices.amountPaid}), 0)::int`,
            })
            .from(invoices)
            .innerJoin(visits, eq(visits.id, invoices.visitId))
            .where(
              and(
                eq(visits.branchId, input.branchId),
                eq(invoices.status, "ISSUED"),
                sql`${invoices.totalAmount} > ${invoices.amountPaid}`,
              ),
            );

          result.financial = {
            paymentsCollectedToday: paidRow?.total ?? 0,
            outstandingInvoiceBalance: outstandingRow?.total ?? 0,
          };
        })(),
      );
    }

    await Promise.all(tasks);

    return result;
  }

  /** Visits registered in the branch during the calendar month (UTC) — “checked in” for reception. */
  async getCheckedInVisits(input: {
    branchId: number;
    year: number;
    month: number;
  }): Promise<CheckedInVisitsReport> {
    const { branchId, year, month } = input;
    const { start, end } = utcMonthBounds(year, month);

    const windowFilter = and(
      eq(visits.branchId, branchId),
      gte(visits.registeredAt, start),
      lt(visits.registeredAt, end),
    );

    const [countRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(visits)
      .where(windowFilter);

    const rowResults = await db
      .select({
        visitId: visits.id,
        ticketNumber: visits.ticketNumber,
        status: visits.status,
        registeredAt: visits.registeredAt,
        patientId: patients.id,
        patientNumber: patients.patientNumber,
        firstName: patients.firstName,
        lastName: patients.lastName,
      })
      .from(visits)
      .innerJoin(patients, eq(patients.id, visits.patientId))
      .where(windowFilter)
      .orderBy(desc(visits.registeredAt))
      .limit(500);

    return {
      visitsRegisteredThisMonth: countRow?.n ?? 0,
      rows: rowResults.map((r) => ({
        visitId: r.visitId,
        ticketNumber: r.ticketNumber,
        status: r.status,
        registeredAt: r.registeredAt,
        patientId: r.patientId,
        patientNumber: r.patientNumber,
        firstName: r.firstName,
        lastName: r.lastName,
      })),
    };
  }

  /**
   * All consultations in the branch for the month with patient + treating doctor (from user_profiles).
   * Visible to roles with `clinical:view_consultations` (and admins).
   */
  async getBranchTreatedConsultations(input: {
    branchId: number;
    year: number;
    month: number;
  }): Promise<BranchTreatedConsultationsReport> {
    const { branchId, year, month } = input;
    const { start, end } = utcMonthBounds(year, month);

    const windowFilter = and(
      eq(visits.branchId, branchId),
      gte(consultations.createdAt, start),
      lt(consultations.createdAt, end),
    );

    const [distinctRow] = await db
      .select({
        n: sql<number>`count(distinct ${visits.patientId})::int`,
      })
      .from(consultations)
      .innerJoin(visits, eq(visits.id, consultations.visitId))
      .where(windowFilter);

    const [totalRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(consultations)
      .innerJoin(visits, eq(visits.id, consultations.visitId))
      .where(windowFilter);

    const rowResults = await db
      .select({
        consultationId: consultations.id,
        visitId: visits.id,
        ticketNumber: visits.ticketNumber,
        visitQueueStatus: visits.status,
        patientId: patients.id,
        patientNumber: patients.patientNumber,
        firstName: patients.firstName,
        lastName: patients.lastName,
        attendedAt: consultations.createdAt,
        treatingDoctorName: sql<string | null>`CASE
          WHEN ${consultations.assignedDoctorId} IS NULL THEN NULL
          ELSE trim(both from concat(
            coalesce(${userProfiles.firstName}, ''),
            ' ',
            coalesce(${userProfiles.lastName}, '')
          ))
        END`,
        invoiceTotal: invoices.totalAmount,
        invoicePaid: invoices.amountPaid,
        invoiceStatus: invoices.status,
      })
      .from(consultations)
      .innerJoin(visits, eq(visits.id, consultations.visitId))
      .innerJoin(patients, eq(patients.id, visits.patientId))
      .leftJoin(
        userProfiles,
        eq(userProfiles.userId, consultations.assignedDoctorId),
      )
      .leftJoin(invoices, eq(invoices.visitId, visits.id))
      .where(windowFilter)
      .orderBy(desc(consultations.createdAt))
      .limit(500);

    return {
      consultationsThisMonth: totalRow?.n ?? 0,
      distinctPatientsThisMonth: distinctRow?.n ?? 0,
      rows: rowResults.map((r) => ({
        consultationId: r.consultationId,
        visitId: r.visitId,
        ticketNumber: r.ticketNumber,
        visitQueueStatus: r.visitQueueStatus,
        patientId: r.patientId,
        patientNumber: r.patientNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        attendedAt: r.attendedAt,
        treatingDoctorName: r.treatingDoctorName,
        invoiceTotal: r.invoiceTotal,
        invoiceAmountPaid: r.invoicePaid,
        invoiceStatus: r.invoiceStatus,
      })),
    };
  }

  /**
   * Clinical workflow steps saved by this staff member in `[year, month)` UTC (from
   * `clinical_submissions.submitted_by_id`). Attributes doctor, optician, triage, etc.
   * who actually saved the form — not the legacy `consultations` table.
   */
  async getDoctorMonthlyActivity(input: {
    branchId: number;
    year: number;
    month: number;
    doctorUserId: string;
  }): Promise<DoctorMonthlyActivity> {
    const { branchId, year, month, doctorUserId } = input;
    const { start, end } = utcMonthBounds(year, month);

    const windowFilter = and(
      eq(visits.branchId, branchId),
      eq(clinicalSubmissions.submittedById, doctorUserId),
      isNotNull(clinicalSubmissions.submittedById),
      gte(clinicalSubmissions.updatedAt, start),
      lt(clinicalSubmissions.updatedAt, end),
    );

    const [distinctRow] = await db
      .select({
        n: sql<number>`count(distinct ${visits.patientId})::int`,
      })
      .from(clinicalSubmissions)
      .innerJoin(visits, eq(visits.id, clinicalSubmissions.visitId))
      .where(windowFilter);

    const [totalRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(clinicalSubmissions)
      .innerJoin(visits, eq(visits.id, clinicalSubmissions.visitId))
      .where(windowFilter);

    const [visitsDistinctRow] = await db
      .select({
        n: sql<number>`count(distinct ${visits.id})::int`,
      })
      .from(clinicalSubmissions)
      .innerJoin(visits, eq(visits.id, clinicalSubmissions.visitId))
      .where(windowFilter);

    const [deptsDistinctRow] = await db
      .select({
        n: sql<number>`count(distinct ${clinicalSubmissions.departmentCode})::int`,
      })
      .from(clinicalSubmissions)
      .innerJoin(visits, eq(visits.id, clinicalSubmissions.visitId))
      .where(windowFilter);

    const rowResults = await db
      .select({
        submissionId: clinicalSubmissions.id,
        visitId: visits.id,
        ticketNumber: visits.ticketNumber,
        visitQueueStatus: visits.status,
        patientId: patients.id,
        patientNumber: patients.patientNumber,
        firstName: patients.firstName,
        lastName: patients.lastName,
        attendedAt: clinicalSubmissions.updatedAt,
        departmentCode: clinicalSubmissions.departmentCode,
      })
      .from(clinicalSubmissions)
      .innerJoin(visits, eq(visits.id, clinicalSubmissions.visitId))
      .innerJoin(patients, eq(patients.id, visits.patientId))
      .where(windowFilter)
      .orderBy(desc(clinicalSubmissions.updatedAt))
      .limit(500);

    return {
      distinctPatientsInMonth: distinctRow?.n ?? 0,
      clinicalStepsInMonth: totalRow?.n ?? 0,
      distinctVisitsInMonth: visitsDistinctRow?.n ?? 0,
      distinctDepartmentsInMonth: deptsDistinctRow?.n ?? 0,
      rows: rowResults.map((r) => ({
        submissionId: r.submissionId,
        visitId: r.visitId,
        ticketNumber: r.ticketNumber ?? "",
        visitQueueStatus: r.visitQueueStatus,
        patientId: r.patientId,
        patientNumber: r.patientNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        attendedAt: r.attendedAt,
        departmentCode: r.departmentCode,
      })),
    };
  }

  private async queueSnapshot(branchId: number) {
    const [waitingRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(visits)
      .where(and(eq(visits.branchId, branchId), eq(visits.status, "WAITING")));

    const [inProgressRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(visits)
      .where(
        and(eq(visits.branchId, branchId), eq(visits.status, "IN_PROGRESS")),
      );

    const [onHoldRow] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(visits)
      .where(and(eq(visits.branchId, branchId), eq(visits.status, "ON_HOLD")));

    return {
      waiting: waitingRow?.n ?? 0,
      inProgress: inProgressRow?.n ?? 0,
      onHold: onHoldRow?.n ?? 0,
    };
  }

  private async paymentsCollectedToday(branchId: number): Promise<number> {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const [paidRow] = await db
      .select({
        total: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .innerJoin(visits, eq(visits.id, invoices.visitId))
      .where(
        and(
          eq(visits.branchId, branchId),
          gte(payments.collectedAt, startOfToday),
        ),
      );
    return paidRow?.total ?? 0;
  }

  private async outstandingIssuedBalance(branchId: number): Promise<number> {
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${invoices.totalAmount} - ${invoices.amountPaid}), 0)::int`,
      })
      .from(invoices)
      .innerJoin(visits, eq(visits.id, invoices.visitId))
      .where(
        and(
          eq(visits.branchId, branchId),
          eq(invoices.status, "ISSUED"),
          sql`${invoices.totalAmount} > ${invoices.amountPaid}`,
        ),
      );
    return row?.total ?? 0;
  }

  private async paymentsCollectedInMonth(
    branchId: number,
    year: number,
    month: number,
  ): Promise<number> {
    const { start, end } = utcMonthBounds(year, month);
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(${payments.amount}), 0)::int`,
      })
      .from(payments)
      .innerJoin(invoices, eq(invoices.id, payments.invoiceId))
      .innerJoin(visits, eq(visits.id, invoices.visitId))
      .where(
        and(
          eq(visits.branchId, branchId),
          gte(payments.collectedAt, start),
          lt(payments.collectedAt, end),
        ),
      );
    return row?.total ?? 0;
  }

  /**
   * Visits in the reporting month: registered in `[start,end)` (UTC), or had a payment
   * collected in that window (captures collections on older visits).
   */
  private reportingMonthVisitFilter(branchId: number, start: Date, end: Date) {
    return and(
      eq(visits.branchId, branchId),
      or(
        and(gte(visits.registeredAt, start), lt(visits.registeredAt, end)),
        sql`exists (
          select 1
          from ${payments}
          inner join ${invoices} on ${invoices.id} = ${payments.invoiceId}
          where ${invoices.visitId} = ${visits.id}
          and ${payments.collectedAt} >= ${start}
          and ${payments.collectedAt} < ${end}
        )`,
      ),
    );
  }

  /** Distinct patients with at least one visit in the reporting month (see `reportingMonthVisitFilter`). */
  private async distinctPatientsVisitedInMonth(
    branchId: number,
    year: number,
    month: number,
  ): Promise<number> {
    const { start, end } = utcMonthBounds(year, month);
    const [row] = await db
      .select({
        n: sql<number>`count(distinct ${visits.patientId})::int`,
      })
      .from(visits)
      .where(this.reportingMonthVisitFilter(branchId, start, end));
    return row?.n ?? 0;
  }

  /**
   * Invoices not completed (draft, or issued with balance): only for visits in the
   * same reporting month window as the patient list (`reportingMonthVisitFilter`).
   */
  private async incompleteInvoicesCount(
    branchId: number,
    year: number,
    month: number,
  ): Promise<number> {
    const { start, end } = utcMonthBounds(year, month);
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(invoices)
      .innerJoin(visits, eq(visits.id, invoices.visitId))
      .where(
        and(
          this.reportingMonthVisitFilter(branchId, start, end),
          or(
            eq(invoices.status, "DRAFT"),
            and(
              eq(invoices.status, "ISSUED"),
              sql`${invoices.totalAmount} > ${invoices.amountPaid}`,
            ),
          ),
        ),
      );
    return row?.n ?? 0;
  }

  /** Sum invoice totals for visits registered in the month (excludes voided invoices). */
  private async invoiceTotalsForVisitsRegisteredInMonth(
    branchId: number,
    year: number,
    month: number,
  ): Promise<number> {
    const { start, end } = utcMonthBounds(year, month);
    const [row] = await db
      .select({
        total: sql<number>`coalesce(sum(CASE
          WHEN ${invoices.id} IS NULL THEN 0
          WHEN ${invoices.status} = 'VOIDED' THEN 0
          ELSE ${invoices.totalAmount}
        END), 0)::int`,
      })
      .from(visits)
      .leftJoin(invoices, eq(invoices.visitId, visits.id))
      .where(
        and(
          eq(visits.branchId, branchId),
          gte(visits.registeredAt, start),
          lt(visits.registeredAt, end),
        ),
      );
    return row?.total ?? 0;
  }

  private async fetchVisitRowsForMonthWithInvoice(
    branchId: number,
    year: number,
    month: number,
  ): Promise<ReportingDashboardRow[]> {
    const { start, end } = utcMonthBounds(year, month);
    const paymentsInMonthExpr = sql<number>`coalesce((
      select sum(${payments.amount})::int
      from ${payments}
      inner join ${invoices} on ${invoices.id} = ${payments.invoiceId}
      where ${invoices.visitId} = ${visits.id}
      and ${payments.collectedAt} >= ${start}
      and ${payments.collectedAt} < ${end}
    ), 0)`.as("payments_in_month");

    const adminRows = await db
      .select({
        visitId: visits.id,
        ticketNumber: visits.ticketNumber,
        visitStatus: visits.status,
        registeredAt: visits.registeredAt,
        patientId: patients.id,
        patientNumber: patients.patientNumber,
        firstName: patients.firstName,
        lastName: patients.lastName,
        doctorLabel: sql<string | null>`CASE
          WHEN ${consultations.assignedDoctorId} IS NULL THEN NULL
          ELSE trim(both from concat(
            coalesce(${userProfiles.firstName}, ''),
            ' ',
            coalesce(${userProfiles.lastName}, '')
          ))
        END`,
        invoiceTotal: invoices.totalAmount,
        invoicePaid: invoices.amountPaid,
        invoiceStatus: invoices.status,
        paymentsInMonth: paymentsInMonthExpr,
      })
      .from(visits)
      .innerJoin(patients, eq(patients.id, visits.patientId))
      .leftJoin(consultations, eq(consultations.visitId, visits.id))
      .leftJoin(
        userProfiles,
        eq(userProfiles.userId, consultations.assignedDoctorId),
      )
      .leftJoin(invoices, eq(invoices.visitId, visits.id))
      .where(this.reportingMonthVisitFilter(branchId, start, end))
      .orderBy(desc(visits.registeredAt))
      .limit(500);

    return adminRows.map((r) => {
      const invoice = invoiceSnapshotMergingPayments(
        r.invoiceTotal,
        r.invoicePaid,
        r.invoiceStatus,
        r.paymentsInMonth ?? 0,
      );
      return {
        id: r.visitId,
        patientId: r.patientId,
        patientNumber: r.patientNumber,
        firstName: r.firstName,
        lastName: r.lastName,
        ticketNumber: r.ticketNumber,
        occurredAt: r.registeredAt,
        queueStatus: toReportingQueueStatus(r.visitStatus),
        paymentStatus: derivePaymentStatus(invoice),
        detail: r.doctorLabel?.trim() ?? "",
        invoice,
      };
    });
  }

  /**
   * Single reporting payload: 3–4 KPI cards + one patient list for the resolved role.
   */
  async getDashboard(input: {
    branchId: number;
    year: number;
    month: number;
    role: ReportingDashboardRole;
    doctorUserId: string;
    /**
     * KES totals, invoice columns, and collection KPIs require this (see `accounting:view_dashboard`).
     * Staff admins / superusers pass true from the router.
     */
    canViewFinancial: boolean;
    summaryIncludes?: {
      patient: boolean;
      financial: boolean;
      prescriptions: boolean;
    };
  }): Promise<ReportingDashboard> {
    const {
      branchId,
      year,
      month,
      role,
      doctorUserId,
      summaryIncludes,
      canViewFinancial,
    } = input;

    if (role === "reception") {
      const checked = await this.getCheckedInVisits({ branchId, year, month });
      const q = await this.queueSnapshot(branchId);
      return {
        role: "reception",
        title: "Reception",
        description: "",
        kpis: [
          {
            label: "Visits registered",
            value: checked.visitsRegisteredThisMonth,
          },
          { label: "Waiting now", value: q.waiting },
          { label: "In progress", value: q.inProgress },
          { label: "On hold", value: q.onHold },
        ],
        showMoney: false,
        rows: checked.rows.map((r) => ({
          id: r.visitId,
          patientId: r.patientId,
          patientNumber: r.patientNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          ticketNumber: r.ticketNumber,
          occurredAt: r.registeredAt,
          queueStatus: toReportingQueueStatus(r.status),
          paymentStatus: "none",
          detail: "",
        })),
      };
    }

    if (role === "doctor") {
      const mine = await this.getDoctorMonthlyActivity({
        branchId,
        year,
        month,
        doctorUserId,
      });

      return {
        role: "doctor",
        title: "Clinical activity",
        description: "",
        showMoney: false,
        showPaymentStatusColumn: false,
        kpis: [
          {
            label: "Patients you saw",
            value: mine.distinctPatientsInMonth,
            hint: "Unique patients you documented this month",
          },
          {
            label: "Visits with your steps",
            value: mine.distinctVisitsInMonth,
            hint: "Visits where you saved at least one workflow step",
          },
          {
            label: "Clinical steps saved",
            value: mine.clinicalStepsInMonth,
            hint: "Total form saves (all stages combined)",
          },
          {
            label: "Departments charted",
            value: mine.distinctDepartmentsInMonth,
            hint: "Distinct workflow areas you used (e.g. triage, optical)",
          },
        ],
        rows: mine.rows.map((r) => ({
          id: r.submissionId,
          patientId: r.patientId,
          patientNumber: r.patientNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          ticketNumber: r.ticketNumber,
          occurredAt: r.attendedAt,
          queueStatus: toReportingQueueStatus(r.visitQueueStatus),
          paymentStatus: "none",
          detail: r.departmentCode,
        })),
      };
    }

    if (role === "clinical") {
      const branch = await this.getBranchTreatedConsultations({
        branchId,
        year,
        month,
      });

      if (!canViewFinancial) {
        return {
          role: "clinical",
          title: "Clinical",
          description: "",
          showMoney: false,
          kpis: [
            {
              label: "Patients visited (month)",
              value: branch.distinctPatientsThisMonth,
            },
            {
              label: "Consultations (month)",
              value: branch.consultationsThisMonth,
            },
          ],
          rows: branch.rows.map((r) => ({
            id: r.consultationId,
            patientId: r.patientId,
            patientNumber: r.patientNumber,
            firstName: r.firstName,
            lastName: r.lastName,
            ticketNumber: r.ticketNumber,
            occurredAt: r.attendedAt,
            queueStatus: toReportingQueueStatus(r.visitQueueStatus),
            paymentStatus: "none",
            detail: r.treatingDoctorName?.trim() || "Unassigned",
          })),
        };
      }

      const [collectedMonth, patientsVisited, incomplete] = await Promise.all([
        this.paymentsCollectedInMonth(branchId, year, month),
        this.distinctPatientsVisitedInMonth(branchId, year, month),
        this.incompleteInvoicesCount(branchId, year, month),
      ]);

      return {
        role: "clinical",
        title: "Clinical",
        description: "",
        showMoney: true,
        kpis: [
          {
            label: "Collected (month)",
            value: collectedMonth,
            unit: "money",
          },
          {
            label: "Patients visited (month)",
            value: patientsVisited,
          },
          { label: "Incomplete invoices", value: incomplete },
          {
            label: "Consultations",
            value: branch.consultationsThisMonth,
          },
        ],
        rows: branch.rows.map((r) => {
          const invoice = invoiceSnapshotFromValues(
            r.invoiceTotal,
            r.invoiceAmountPaid,
            r.invoiceStatus,
          );
          return {
            id: r.consultationId,
            patientId: r.patientId,
            patientNumber: r.patientNumber,
            firstName: r.firstName,
            lastName: r.lastName,
            ticketNumber: r.ticketNumber,
            occurredAt: r.attendedAt,
            queueStatus: toReportingQueueStatus(r.visitQueueStatus),
            paymentStatus: derivePaymentStatus(invoice),
            detail: r.treatingDoctorName?.trim() || "Unassigned",
            invoice,
          };
        }),
      };
    }

    if (role === "summary") {
      const inc = summaryIncludes ?? {
        patient: false,
        financial: false,
        prescriptions: false,
      };

      if (inc.financial) {
        const [billedMonth, collectedMonth, patientsVisited, incomplete] =
          await Promise.all([
            this.invoiceTotalsForVisitsRegisteredInMonth(branchId, year, month),
            this.paymentsCollectedInMonth(branchId, year, month),
            this.distinctPatientsVisitedInMonth(branchId, year, month),
            this.incompleteInvoicesCount(branchId, year, month),
          ]);
        const rows = await this.fetchVisitRowsForMonthWithInvoice(
          branchId,
          year,
          month,
        );
        return {
          role: "summary",
          title: "Finance",
          description: "",
          showMoney: true,
          kpis: [
            {
              label: "Collected (month)",
              value: collectedMonth,
              unit: "money",
            },
            {
              label: "Patients visited (month)",
              value: patientsVisited,
            },
            { label: "Incomplete invoices", value: incomplete },
            { label: "Billed (month)", value: billedMonth, unit: "money" },
          ],
          rows,
        };
      }

      const k = await this.getKpis({
        branchId,
        includePatient: inc.patient,
        includeClinicalConsultations: false,
        includeClinicalPrescriptions: inc.prescriptions,
        includeQueue: false,
        includeFinancial: false,
      });
      const kpis: ReportingDashboardKpi[] = [];
      if (k.patient) {
        kpis.push(
          { label: "Total patients", value: k.patient.totalPatients },
          { label: "Active patients", value: k.patient.activePatients },
          {
            label: "New this month",
            value: k.patient.newRegistrationsMonth,
          },
        );
      }
      if (k.clinical?.prescriptionsToday !== undefined) {
        kpis.push({
          label: "Prescriptions today",
          value: k.clinical.prescriptionsToday,
        });
      }
      return {
        role: "summary",
        title: "Overview",
        description: "",
        showMoney: false,
        kpis: kpis.slice(0, 4),
        rows: [],
      };
    }

    const [billedMonth, collectedMonth, patientsVisited, incomplete] =
      await Promise.all([
        this.invoiceTotalsForVisitsRegisteredInMonth(branchId, year, month),
        this.paymentsCollectedInMonth(branchId, year, month),
        this.distinctPatientsVisitedInMonth(branchId, year, month),
        this.incompleteInvoicesCount(branchId, year, month),
      ]);
    const rows = await this.fetchVisitRowsForMonthWithInvoice(
      branchId,
      year,
      month,
    );

    return {
      role: "admin",
      title: "Administrator",
      description: "",
      showMoney: true,
      kpis: [
        { label: "Collected (month)", value: collectedMonth, unit: "money" },
        {
          label: "Patients visited (month)",
          value: patientsVisited,
        },
        { label: "Incomplete invoices", value: incomplete },
        { label: "Billed (month)", value: billedMonth, unit: "money" },
      ],
      rows,
    };
  }

  async getDayEndExport(input: {
    branchId: number;
    role: ReportingDashboardRole;
    doctorUserId: string;
    canViewFinancial: boolean;
    summaryIncludes?: {
      patient: boolean;
      financial: boolean;
      prescriptions: boolean;
    };
  }): Promise<ReportingDayEndExport> {
    const now = new Date();
    const monthly = await this.getDashboard({
      ...input,
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    });
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(startOfToday);
    endOfToday.setDate(endOfToday.getDate() + 1);
    const rows = monthly.rows.filter(
      (row) => row.occurredAt >= startOfToday && row.occurredAt < endOfToday,
    );
    return {
      generatedAt: now,
      showMoney: monthly.showMoney,
      showPaymentStatusColumn: monthly.showPaymentStatusColumn,
      rows,
    };
  }
}

export const reportingService = new ReportingService();
