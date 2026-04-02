"use client";

import { RouteGuard } from "@/app/auth/components/route-guard";
import { OphthalmicExaminationForm } from "./_components/ophthalmic-examination-form";
import { VisitPatientBanner } from "./_components/visit-patient-banner";

const PREVIEW_VISIT_ID = "preview";

export default function ClinicalHomePage() {
  return (
    <RouteGuard required="clinical:create_consultation">
      <div className="mx-auto max-w-4xl space-y-8">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Clinical</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl">
            Preview the ophthalmic examination form with a sample patient. No
            server calls are made on this page.
          </p>
        </div>

        <VisitPatientBanner
          patientName="Sample Patient"
          patientNumber="DEMO-001"
          ticketNumber="001"
          registeredAt={new Date()}
        />

        <OphthalmicExaminationForm visitId={PREVIEW_VISIT_ID} previewMode />
      </div>
    </RouteGuard>
  );
}
