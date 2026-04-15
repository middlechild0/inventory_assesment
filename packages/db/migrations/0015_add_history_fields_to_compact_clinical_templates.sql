WITH compact_schema AS (
  SELECT
    $json$
    {
      "fields": [
        { "key": "vaRightCorrectedDistance", "label": "Right Eye (OD)", "type": "text" },
        { "key": "vaLeftCorrectedDistance", "label": "Left Eye (OS)", "type": "text" },
        { "key": "iopMmhg", "label": "Both Eyes (OU)", "type": "text" },
        { "key": "chiefComplaint", "label": "Chief Complaint", "type": "richtext" },
        { "key": "history", "label": "History", "type": "richtext" },
        { "key": "pastOcularHistory", "label": "Past Ocular History", "type": "richtext" },
        { "key": "medicalHistory", "label": "Medical History", "type": "richtext" },
        { "key": "medications", "label": "Medications", "type": "richtext" },
        { "key": "familyHistory", "label": "Family History", "type": "richtext" },
        { "key": "externalExam", "label": "Examination", "type": "richtext" },
        { "key": "rxRightSph", "label": "Rx Right SPH", "type": "text" },
        { "key": "rxRightCyl", "label": "Rx Right CYL", "type": "text" },
        { "key": "rxRightAxis", "label": "Rx Right AXIS", "type": "text" },
        { "key": "rxRightAdd", "label": "Rx Right ADD", "type": "text" },
        { "key": "rxLeftSph", "label": "Rx Left SPH", "type": "text" },
        { "key": "rxLeftCyl", "label": "Rx Left CYL", "type": "text" },
        { "key": "rxLeftAxis", "label": "Rx Left AXIS", "type": "text" },
        { "key": "rxLeftAdd", "label": "Rx Left ADD", "type": "text" },
        { "key": "diagnosisBothEyes", "label": "Diagnosis applies to both eyes", "type": "checkbox" },
        { "key": "commentsAdvice", "label": "Doctor's Notes", "type": "richtext" },
        { "key": "billingAmount", "label": "Billing Amount", "type": "text" },
        { "key": "followUpDate", "label": "Follow-up Date", "type": "text" }
      ]
    }
    $json$::jsonb AS schema
)
INSERT INTO "clinical_templates" (
  "department_code",
  "name",
  "schema",
  "is_active"
)
SELECT
  t.department_code,
  t.name,
  s.schema,
  true
FROM (
  VALUES
    ('DOCTOR', 'Ophthalmic Examination (Template)'),
    ('TRIAGE', 'Ophthalmic Examination (Template - Triage)')
) AS t(department_code, name)
CROSS JOIN compact_schema s
ON CONFLICT ("department_code")
DO UPDATE
SET
  "name" = EXCLUDED."name",
  "schema" = EXCLUDED."schema",
  "is_active" = EXCLUDED."is_active",
  "updated_at" = now();

