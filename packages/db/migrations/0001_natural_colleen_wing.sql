CREATE TABLE "clinical_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visit_id" uuid NOT NULL,
	"department_code" text NOT NULL,
	"data" jsonb NOT NULL,
	"submitted_by_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_submissions_visit_id_department_code_unique" UNIQUE("visit_id","department_code")
);
--> statement-breakpoint
CREATE TABLE "clinical_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_code" text NOT NULL,
	"name" text NOT NULL,
	"schema" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "clinical_templates_department_code_unique" UNIQUE("department_code")
);
--> statement-breakpoint
ALTER TABLE "invoice_line_items" ALTER COLUMN "billable_item_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "receipt_number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_line_items" ADD COLUMN "is_manual" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice_line_items" ADD COLUMN "entered_by_id" uuid;--> statement-breakpoint
ALTER TABLE "invoice_line_items" ADD COLUMN "charge_note" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "collected_by_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "collector_role_snapshot" text NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "external_reference" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "collected_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "clinical_submissions" ADD CONSTRAINT "clinical_submissions_visit_id_visits_id_fk" FOREIGN KEY ("visit_id") REFERENCES "public"."visits"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clinical_submissions" ADD CONSTRAINT "clinical_submissions_submitted_by_id_user_profiles_user_id_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_line_items" ADD CONSTRAINT "invoice_line_items_entered_by_id_user_profiles_user_id_fk" FOREIGN KEY ("entered_by_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_collected_by_id_user_profiles_user_id_fk" FOREIGN KEY ("collected_by_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE no action ON UPDATE no action;