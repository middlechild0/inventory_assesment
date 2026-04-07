INSERT INTO "clinical_templates" (
  "department_code",
  "name",
  "schema",
  "is_active"
)
SELECT
  'TRIAGE',
  'Ophthalmic Examination (Template - Triage)',
  t."schema",
  true
FROM "clinical_templates" t
WHERE t."department_code" = 'DOCTOR'
ON CONFLICT ("department_code")
DO UPDATE
SET
  "name" = EXCLUDED."name",
  "schema" = EXCLUDED."schema",
  "is_active" = EXCLUDED."is_active",
  "updated_at" = now();

