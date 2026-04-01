ALTER TABLE "invoice_line_items"
  ALTER COLUMN "billable_item_id" DROP NOT NULL;

ALTER TABLE "invoice_line_items"
  ADD COLUMN "is_manual" boolean DEFAULT false NOT NULL,
  ADD COLUMN "entered_by_id" uuid,
  ADD COLUMN "charge_note" text;

ALTER TABLE "invoice_line_items"
  ADD CONSTRAINT "invoice_line_items_entered_by_id_user_profiles_user_id_fk"
  FOREIGN KEY ("entered_by_id")
  REFERENCES "public"."user_profiles"("user_id")
  ON DELETE NO ACTION
  ON UPDATE NO ACTION;

UPDATE "payments"
SET "receipt_number" = 'LEGACY-' || "id"
WHERE "receipt_number" IS NULL;

ALTER TABLE "payments"
  ALTER COLUMN "receipt_number" SET NOT NULL;

ALTER TABLE "payments"
  ADD COLUMN "collected_by_id" uuid,
  ADD COLUMN "collector_role_snapshot" text,
  ADD COLUMN "external_reference" text,
  ADD COLUMN "notes" text,
  ADD COLUMN "collected_at" timestamp DEFAULT now() NOT NULL;

UPDATE "payments"
SET
  "collected_by_id" = (
    SELECT up."user_id"
    FROM "user_profiles" up
    ORDER BY up."created_at" ASC
    LIMIT 1
  ),
  "collector_role_snapshot" = COALESCE("collector_role_snapshot", 'LEGACY')
WHERE "collected_by_id" IS NULL;

ALTER TABLE "payments"
  ALTER COLUMN "collected_by_id" SET NOT NULL,
  ALTER COLUMN "collector_role_snapshot" SET NOT NULL;

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_collected_by_id_user_profiles_user_id_fk"
  FOREIGN KEY ("collected_by_id")
  REFERENCES "public"."user_profiles"("user_id")
  ON DELETE NO ACTION
  ON UPDATE NO ACTION;
