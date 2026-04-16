CREATE TABLE IF NOT EXISTS "clinical_templates" (
  "id" serial PRIMARY KEY NOT NULL,
  "department_code" text NOT NULL,
  "name" text NOT NULL,
  "schema" jsonb NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "clinical_templates_department_code_unique" UNIQUE("department_code")
);

CREATE TABLE IF NOT EXISTS "clinical_submissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "visit_id" uuid NOT NULL,
  "department_code" text NOT NULL,
  "data" jsonb NOT NULL,
  "submitted_by_id" uuid,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);

DO $$
BEGIN
  ALTER TABLE "clinical_submissions"
    ADD CONSTRAINT "clinical_submissions_visit_id_department_code_unique"
    UNIQUE ("visit_id", "department_code");
EXCEPTION
  WHEN duplicate_table THEN NULL;
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "clinical_submissions"
    ADD CONSTRAINT "clinical_submissions_visit_id_visits_id_fk"
    FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "clinical_submissions"
    ADD CONSTRAINT "clinical_submissions_submitted_by_id_user_profiles_user_id_fk"
    FOREIGN KEY ("submitted_by_id") REFERENCES "public"."user_profiles"("user_id")
    ON DELETE no action ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

