INSERT INTO "clinical_templates" (
  "department_code",
  "name",
  "schema",
  "is_active"
)
VALUES (
  'DOCTOR',
  'Ophthalmic Examination (Template)',
  $json$
  {
    "fields": [
      { "key": "vaRightUncorrectedDistance", "label": "R Uncorrected Distance", "type": "text" },
      { "key": "vaRightUncorrectedNear", "label": "R Uncorrected Near", "type": "text" },
      { "key": "vaRightCorrectedDistance", "label": "R Corrected Distance", "type": "text" },
      { "key": "vaRightCorrectedNear", "label": "R Corrected Near", "type": "text" },
      { "key": "vaRightPinholeNotes", "label": "R Pinhole / Notes", "type": "textarea" },
      { "key": "vaLeftUncorrectedDistance", "label": "L Uncorrected Distance", "type": "text" },
      { "key": "vaLeftUncorrectedNear", "label": "L Uncorrected Near", "type": "text" },
      { "key": "vaLeftCorrectedDistance", "label": "L Corrected Distance", "type": "text" },
      { "key": "vaLeftCorrectedNear", "label": "L Corrected Near", "type": "text" },
      { "key": "vaLeftPinholeNotes", "label": "L Pinhole / Notes", "type": "textarea" },
      { "key": "chiefComplaint", "label": "Chief Complaint", "type": "richtext" },
      { "key": "presentingHistory", "label": "Presenting History", "type": "richtext" },
      { "key": "pastOcularHistory", "label": "Past Ocular History", "type": "richtext" },
      { "key": "medicalHistory", "label": "Medical History", "type": "richtext" },
      { "key": "medications", "label": "Medications", "type": "richtext" },
      { "key": "familyHistory", "label": "Family History", "type": "richtext" },
      { "key": "externalExam", "label": "External Exam", "type": "richtext" },
      { "key": "pupils", "label": "Pupils", "type": "richtext" },
      { "key": "anteriorSegment", "label": "Anterior Segment", "type": "richtext" },
      { "key": "iopMmhg", "label": "IOP (mmHg)", "type": "text" },
      { "key": "posteriorSegment", "label": "Posterior Segment", "type": "richtext" },
      { "key": "coverTest", "label": "Cover Test", "type": "text" },
      { "key": "fundoscopy", "label": "Fundoscopy", "type": "richtext" },
      { "key": "motility", "label": "Motility", "type": "text" },
      { "key": "findings", "label": "Findings", "type": "richtext" },
      { "key": "rxRightSph", "label": "Rx Right SPH", "type": "text" },
      { "key": "rxRightCyl", "label": "Rx Right CYL", "type": "text" },
      { "key": "rxRightAxis", "label": "Rx Right AXIS", "type": "text" },
      { "key": "rxRightAdd", "label": "Rx Right ADD", "type": "text" },
      { "key": "rxRightPrism", "label": "Rx Right Prism", "type": "text" },
      { "key": "rxLeftSph", "label": "Rx Left SPH", "type": "text" },
      { "key": "rxLeftCyl", "label": "Rx Left CYL", "type": "text" },
      { "key": "rxLeftAxis", "label": "Rx Left AXIS", "type": "text" },
      { "key": "rxLeftAdd", "label": "Rx Left ADD", "type": "text" },
      { "key": "rxLeftPrism", "label": "Rx Left Prism", "type": "text" },
      { "key": "lensDescription", "label": "Lens Description", "type": "textarea" },
      { "key": "frameRecommendation", "label": "Frame Recommendation", "type": "textarea" },
      { "key": "billingAmount", "label": "Billing Amount", "type": "text" },
      { "key": "commentsAdvice", "label": "Comments / Advice", "type": "richtext" },
      { "key": "diagnosisBothEyes", "label": "Diagnosis applies to both eyes", "type": "checkbox" },
      { "key": "diagnosisRightEyeOnly", "label": "Diagnosis right eye only", "type": "checkbox" },
      { "key": "diagnosisLeftEyeOnly", "label": "Diagnosis left eye only", "type": "checkbox" },
      { "key": "dxMyopia", "label": "Myopia", "type": "checkbox" },
      { "key": "dxHyperopia", "label": "Hyperopia", "type": "checkbox" },
      { "key": "dxAstigmatism", "label": "Astigmatism", "type": "checkbox" },
      { "key": "dxPresbyopia", "label": "Presbyopia", "type": "checkbox" },
      { "key": "dxCataract", "label": "Cataract", "type": "checkbox" },
      { "key": "dxGlaucoma", "label": "Glaucoma", "type": "checkbox" },
      { "key": "dxDryEyeSyndrome", "label": "Dry Eye Syndrome", "type": "checkbox" },
      { "key": "dxConjunctivitis", "label": "Conjunctivitis", "type": "checkbox" },
      { "key": "dxAmblyopia", "label": "Amblyopia", "type": "checkbox" },
      { "key": "dxStrabismus", "label": "Strabismus", "type": "checkbox" },
      { "key": "dxDiabeticRetinopathy", "label": "Diabetic Retinopathy", "type": "checkbox" },
      { "key": "dxMacularDegeneration", "label": "Macular Degeneration", "type": "checkbox" },
      { "key": "dxBlepharitis", "label": "Blepharitis", "type": "checkbox" },
      { "key": "dxPterygium", "label": "Pterygium", "type": "checkbox" },
      { "key": "dxOther", "label": "Other diagnosis (specify)", "type": "text" },
      { "key": "followUpDate", "label": "Follow-up Date", "type": "text" },
      { "key": "referredTo", "label": "Referred To", "type": "text" }
    ]
  }
  $json$::jsonb,
  true
)
ON CONFLICT ("department_code")
DO UPDATE
SET
  "name" = EXCLUDED."name",
  "schema" = EXCLUDED."schema",
  "is_active" = EXCLUDED."is_active",
  "updated_at" = now();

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

