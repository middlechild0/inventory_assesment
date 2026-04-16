import { sql } from "drizzle-orm";
import { db } from "./client";

const EXPECTED_TABLES = [
  "user_profiles",
  "branches",
  "permissions",
  "permission_groups",
  "permission_group_items",
  "staff",
  "staff_permissions",
  "audit_logs",
  /** Insurance payment + claims (migration 0002_polite_genesis.sql) */
  "insurance_claims",
] as const;

/** Columns required for INSURANCE cashier payments (same migration). */
const PAYMENTS_INSURANCE_COLUMNS = [
  "insurance_provider_id",
  "insurance_provider_scheme_id",
] as const;

async function main() {
  console.log("Verifying DB schema...");
  try {
    const result = await db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);
    const rows =
      (result as unknown as { rows: { table_name: string }[] }).rows ?? [];
    const found = rows.map((r) => r.table_name);
    const missing = EXPECTED_TABLES.filter((t) => !found.includes(t));

    console.log("Found tables:", found.length, found);
    if (missing.length > 0) {
      console.warn("Missing tables:", missing);
      process.exit(1);
    }
    console.log("All expected tables present.");

    const colResult = await db.execute(sql`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'payments'
    `);
    const paymentCols =
      (colResult as unknown as { rows: { column_name: string }[] }).rows?.map(
        (r) => r.column_name,
      ) ?? [];
    const missingCols = PAYMENTS_INSURANCE_COLUMNS.filter(
      (c) => !paymentCols.includes(c),
    );
    if (missingCols.length > 0) {
      console.warn(
        'Table "payments" is missing columns (run `bun run db:push` from repo root):',
        missingCols,
      );
      process.exit(1);
    }
    console.log("Payments table has insurance columns.");
  } catch (e) {
    console.error("Error verifying schema:", e);
    process.exit(1);
  }
  process.exit(0);
}

main();
