import { eq } from "drizzle-orm";
import { db } from "../client";
import { clinicalTemplates } from "../schema";

type ClinicalTemplateSeed = {
  departmentCode: string;
  name: string;
  schema: {
    fields: Array<{
      key: string;
      label: string;
      type: "text" | "textarea" | "richtext" | "checkbox" | "select";
      placeholder?: string;
      options?: string[];
      required?: boolean;
    }>;
  };
  isActive: boolean;
};

function allowClinicalTemplateOverwrite(): boolean {
  return (
    process.env.NODE_ENV === "development" ||
    process.env.ALLOW_WORKFLOW_SEED_OVERWRITE === "1"
  );
}

const genericNotesTemplate: ClinicalTemplateSeed = {
  departmentCode: "GENERIC_NOTES",
  name: "Generic Notes",
  isActive: true,
  schema: {
    fields: [
      {
        key: "notes",
        label: "Notes",
        type: "richtext",
        placeholder: "Add notes…",
      },
    ],
  },
};

const doctorOphthalmicExamTemplate: ClinicalTemplateSeed = {
  departmentCode: "DOCTOR",
  name: "Ophthalmic Examination (Template)",
  isActive: true,
  schema: {
    fields: [
      // Patient registration demographics are intentionally excluded here.
      // This template captures doctor-only clinical data.

      // 1) Visual acuity
      {
        key: "vaRightUncorrectedDistance",
        label: "R Uncorrected Distance",
        type: "text",
      },
      {
        key: "vaRightUncorrectedNear",
        label: "R Uncorrected Near",
        type: "text",
      },
      {
        key: "vaRightCorrectedDistance",
        label: "R Corrected Distance",
        type: "text",
      },
      { key: "vaRightCorrectedNear", label: "R Corrected Near", type: "text" },
      {
        key: "vaRightPinholeNotes",
        label: "R Pinhole / Notes",
        type: "textarea",
      },
      {
        key: "vaLeftUncorrectedDistance",
        label: "L Uncorrected Distance",
        type: "text",
      },
      {
        key: "vaLeftUncorrectedNear",
        label: "L Uncorrected Near",
        type: "text",
      },
      {
        key: "vaLeftCorrectedDistance",
        label: "L Corrected Distance",
        type: "text",
      },
      { key: "vaLeftCorrectedNear", label: "L Corrected Near", type: "text" },
      {
        key: "vaLeftPinholeNotes",
        label: "L Pinhole / Notes",
        type: "textarea",
      },

      // 2) Chief complaint
      { key: "chiefComplaint", label: "Chief Complaint", type: "richtext" },

      // 3) History
      {
        key: "presentingHistory",
        label: "Presenting History",
        type: "richtext",
      },
      {
        key: "pastOcularHistory",
        label: "Past Ocular History",
        type: "richtext",
      },
      { key: "medicalHistory", label: "Medical History", type: "richtext" },
      { key: "medications", label: "Medications", type: "richtext" },
      { key: "familyHistory", label: "Family History", type: "richtext" },

      // 4) Examination
      { key: "externalExam", label: "External Exam", type: "richtext" },
      { key: "pupils", label: "Pupils", type: "richtext" },
      { key: "anteriorSegment", label: "Anterior Segment", type: "richtext" },
      { key: "iopMmhg", label: "IOP (mmHg)", type: "text" },
      { key: "posteriorSegment", label: "Posterior Segment", type: "richtext" },
      { key: "coverTest", label: "Cover Test", type: "text" },
      { key: "fundoscopy", label: "Fundoscopy", type: "richtext" },
      { key: "motility", label: "Motility", type: "text" },

      // 5) Findings
      { key: "findings", label: "Findings", type: "richtext" },

      // 6) Prescription (Spectacles Rx)
      { key: "rxRightSph", label: "Rx Right SPH", type: "text" },
      { key: "rxRightCyl", label: "Rx Right CYL", type: "text" },
      { key: "rxRightAxis", label: "Rx Right AXIS", type: "text" },
      { key: "rxRightAdd", label: "Rx Right ADD", type: "text" },
      { key: "rxRightPrism", label: "Rx Right Prism", type: "text" },
      { key: "rxLeftSph", label: "Rx Left SPH", type: "text" },
      { key: "rxLeftCyl", label: "Rx Left CYL", type: "text" },
      { key: "rxLeftAxis", label: "Rx Left AXIS", type: "text" },
      { key: "rxLeftAdd", label: "Rx Left ADD", type: "text" },
      { key: "rxLeftPrism", label: "Rx Left Prism", type: "text" },
      { key: "lensDescription", label: "Lens Description", type: "textarea" },
      {
        key: "frameRecommendation",
        label: "Frame Recommendation",
        type: "textarea",
      },

      // Doctor enters billing amount guidance here for cashier/billing stage
      { key: "billingAmount", label: "Billing Amount", type: "text" },

      // 7) Comments / Advice
      { key: "commentsAdvice", label: "Comments / Advice", type: "richtext" },

      // 8) Diagnosis
      {
        key: "diagnosisBothEyes",
        label: "Diagnosis applies to both eyes",
        type: "checkbox",
      },
      {
        key: "diagnosisRightEyeOnly",
        label: "Diagnosis right eye only",
        type: "checkbox",
      },
      {
        key: "diagnosisLeftEyeOnly",
        label: "Diagnosis left eye only",
        type: "checkbox",
      },
      { key: "dxMyopia", label: "Myopia", type: "checkbox" },
      { key: "dxHyperopia", label: "Hyperopia", type: "checkbox" },
      { key: "dxAstigmatism", label: "Astigmatism", type: "checkbox" },
      { key: "dxPresbyopia", label: "Presbyopia", type: "checkbox" },
      { key: "dxCataract", label: "Cataract", type: "checkbox" },
      { key: "dxGlaucoma", label: "Glaucoma", type: "checkbox" },
      { key: "dxDryEyeSyndrome", label: "Dry Eye Syndrome", type: "checkbox" },
      { key: "dxConjunctivitis", label: "Conjunctivitis", type: "checkbox" },
      { key: "dxAmblyopia", label: "Amblyopia", type: "checkbox" },
      { key: "dxStrabismus", label: "Strabismus", type: "checkbox" },
      {
        key: "dxDiabeticRetinopathy",
        label: "Diabetic Retinopathy",
        type: "checkbox",
      },
      {
        key: "dxMacularDegeneration",
        label: "Macular Degeneration",
        type: "checkbox",
      },
      { key: "dxBlepharitis", label: "Blepharitis", type: "checkbox" },
      { key: "dxPterygium", label: "Pterygium", type: "checkbox" },
      { key: "dxOther", label: "Other diagnosis (specify)", type: "text" },
      { key: "followUpDate", label: "Follow-up Date", type: "text" },
      { key: "referredTo", label: "Referred To", type: "text" },
    ],
  },
};

const opticianOphthalmicExamTemplate: ClinicalTemplateSeed = {
  departmentCode: "OPTICIAN",
  name: "Ophthalmic Examination (Template - Optician)",
  isActive: true,
  schema: doctorOphthalmicExamTemplate.schema,
};

const triageOphthalmicExamTemplate: ClinicalTemplateSeed = {
  departmentCode: "TRIAGE",
  name: "Ophthalmic Examination (Template - Triage)",
  isActive: true,
  schema: doctorOphthalmicExamTemplate.schema,
};

const DEFAULT_TEMPLATES: ClinicalTemplateSeed[] = [
  triageOphthalmicExamTemplate,
  doctorOphthalmicExamTemplate,
  opticianOphthalmicExamTemplate,
  genericNotesTemplate,
];

export async function seedClinicalTemplates() {
  const allowOverwrite = allowClinicalTemplateOverwrite();

  console.log("Seeding clinical templates…");

  for (const tpl of DEFAULT_TEMPLATES) {
    const existing = await db.query.clinicalTemplates.findFirst({
      where: eq(clinicalTemplates.departmentCode, tpl.departmentCode),
    });

    if (existing) {
      if (allowOverwrite) {
        await db
          .update(clinicalTemplates)
          .set({
            name: tpl.name,
            schema: tpl.schema,
            isActive: tpl.isActive,
          })
          .where(eq(clinicalTemplates.id, existing.id));
      }
      continue;
    }

    await db.insert(clinicalTemplates).values({
      departmentCode: tpl.departmentCode,
      name: tpl.name,
      schema: tpl.schema,
      isActive: tpl.isActive,
    });
  }

  console.log("Finished seeding clinical templates 🌱");
}

if (require.main === module) {
  seedClinicalTemplates()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
