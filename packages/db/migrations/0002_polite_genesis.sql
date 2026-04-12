CREATE TYPE "public"."insurance_claim_status" AS ENUM('PENDING', 'PARTIALLY_RECEIVED', 'SETTLED');--> statement-breakpoint
CREATE TABLE "insurance_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"branch_id" integer NOT NULL,
	"patient_id" uuid NOT NULL,
	"insurance_provider_id" integer NOT NULL,
	"insurance_provider_scheme_id" integer,
	"expected_amount" integer NOT NULL,
	"amount_received" integer DEFAULT 0 NOT NULL,
	"status" "insurance_claim_status" DEFAULT 'PENDING' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "insurance_claims_invoice_id_unique" UNIQUE("invoice_id")
);
--> statement-breakpoint
CREATE TABLE "insurance_remittance_allocations" (
	"id" serial PRIMARY KEY NOT NULL,
	"remittance_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "insurance_remittances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" integer NOT NULL,
	"insurance_provider_id" integer NOT NULL,
	"amount" integer NOT NULL,
	"reference_number" text NOT NULL,
	"notes" text,
	"received_at" timestamp DEFAULT now() NOT NULL,
	"recorded_by_id" uuid NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "insurance_provider_id" integer;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "insurance_provider_scheme_id" integer;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_insurance_provider_id_insurance_providers_id_fk" FOREIGN KEY ("insurance_provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_claims" ADD CONSTRAINT "insurance_claims_insurance_provider_scheme_id_insurance_provider_schemes_id_fk" FOREIGN KEY ("insurance_provider_scheme_id") REFERENCES "public"."insurance_provider_schemes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_remittance_allocations" ADD CONSTRAINT "insurance_remittance_allocations_remittance_id_insurance_remittances_id_fk" FOREIGN KEY ("remittance_id") REFERENCES "public"."insurance_remittances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_remittance_allocations" ADD CONSTRAINT "insurance_remittance_allocations_claim_id_insurance_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."insurance_claims"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_remittances" ADD CONSTRAINT "insurance_remittances_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_remittances" ADD CONSTRAINT "insurance_remittances_insurance_provider_id_insurance_providers_id_fk" FOREIGN KEY ("insurance_provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insurance_remittances" ADD CONSTRAINT "insurance_remittances_recorded_by_id_user_profiles_user_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."user_profiles"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_insurance_provider_id_insurance_providers_id_fk" FOREIGN KEY ("insurance_provider_id") REFERENCES "public"."insurance_providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_insurance_provider_scheme_id_insurance_provider_schemes_id_fk" FOREIGN KEY ("insurance_provider_scheme_id") REFERENCES "public"."insurance_provider_schemes"("id") ON DELETE set null ON UPDATE no action;