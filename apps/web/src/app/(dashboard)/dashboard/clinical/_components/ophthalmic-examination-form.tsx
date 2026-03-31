"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@visyx/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Checkbox } from "@visyx/ui/checkbox";
import { Input } from "@visyx/ui/input";
import { Label } from "@visyx/ui/label";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { SimpleRichTextEditor } from "@/components/rich-text";

const STEPS = [
  "History",
  "Visual acuity",
  "IOP & pupils",
  "Anterior segment",
  "Posterior segment",
  "Diagnosis & plan",
] as const;

const diagnosisKeys = [
  "dxCataract",
  "dxGlaucomaSuspect",
  "dxRefractiveError",
  "dxDiabeticRetinopathy",
  "dxAmd",
  "dxDryEye",
  "dxAllergicConjunctivitis",
] as const;

const ophthalmicExamSchema = z.object({
  chiefComplaint: z.string(),
  historyPresentIllness: z.string(),
  pastOcularHistory: z.string(),
  vaOdDistance: z.string(),
  vaOsDistance: z.string(),
  vaOdNear: z.string(),
  vaOsNear: z.string(),
  iopOd: z.string(),
  iopOs: z.string(),
  pupils: z.string(),
  anteriorSegment: z.string(),
  slitLampNotes: z.string(),
  posteriorSegment: z.string(),
  dxCataract: z.boolean(),
  dxGlaucomaSuspect: z.boolean(),
  dxRefractiveError: z.boolean(),
  dxDiabeticRetinopathy: z.boolean(),
  dxAmd: z.boolean(),
  dxDryEye: z.boolean(),
  dxAllergicConjunctivitis: z.boolean(),
  diagnosisFreeText: z.string(),
  plan: z.string(),
  followUp: z.string(),
});

export type OphthalmicExamFormValues = z.infer<typeof ophthalmicExamSchema>;

const emptyValues: OphthalmicExamFormValues = {
  chiefComplaint: "",
  historyPresentIllness: "",
  pastOcularHistory: "",
  vaOdDistance: "",
  vaOsDistance: "",
  vaOdNear: "",
  vaOsNear: "",
  iopOd: "",
  iopOs: "",
  pupils: "",
  anteriorSegment: "",
  slitLampNotes: "",
  posteriorSegment: "",
  dxCataract: false,
  dxGlaucomaSuspect: false,
  dxRefractiveError: false,
  dxDiabeticRetinopathy: false,
  dxAmd: false,
  dxDryEye: false,
  dxAllergicConjunctivitis: false,
  diagnosisFreeText: "",
  plan: "",
  followUp: "",
};

const DX_LABELS: Record<(typeof diagnosisKeys)[number], string> = {
  dxCataract: "Cataract",
  dxGlaucomaSuspect: "Glaucoma / suspect",
  dxRefractiveError: "Refractive error",
  dxDiabeticRetinopathy: "Diabetic retinopathy",
  dxAmd: "Age-related macular degeneration",
  dxDryEye: "Dry eye disease",
  dxAllergicConjunctivitis: "Allergic conjunctivitis",
};

type OphthalmicExaminationFormProps = {
  visitId: string;
  /** When true, skips localStorage draft load/save (preview on clinical home). */
  previewMode?: boolean;
};

function draftKey(visitId: string) {
  return `ophthalmic-exam:${visitId}`;
}

export function OphthalmicExaminationForm({
  visitId,
  previewMode = false,
}: OphthalmicExaminationFormProps) {
  const storageKey = useMemo(() => draftKey(visitId), [visitId]);
  const [step, setStep] = useState(0);

  const form = useForm<OphthalmicExamFormValues>({
    resolver: zodResolver(ophthalmicExamSchema),
    defaultValues: emptyValues,
  });

  useEffect(() => {
    if (previewMode || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<OphthalmicExamFormValues>;
      form.reset({ ...emptyValues, ...parsed });
    } catch {
      // ignore corrupt draft
    }
  }, [form, previewMode, storageKey]);

  const values = form.watch();
  useEffect(() => {
    if (previewMode || typeof window === "undefined") return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(values));
      } catch {
        // quota / private mode
      }
    }, 500);
    return () => window.clearTimeout(t);
  }, [values, storageKey, previewMode]);

  const onSubmit = form.handleSubmit((data) => {
    if (!previewMode && typeof window !== "undefined") {
      try {
        localStorage.setItem(storageKey, JSON.stringify(data));
      } catch {
        /* ignore */
      }
    }
    toast.success("Examination saved (draft stored locally until clinical API is wired).");
  });

  const { control, register } = form;

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {STEPS.map((label, i) => (
          <Button
            key={label}
            type="button"
            variant={i === step ? "default" : "outline"}
            size="sm"
            className="rounded-full"
            onClick={() => setStep(i)}
          >
            {i + 1}. {label}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{STEPS[step]}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {step === 0 && (
            <>
              <Controller
                name="chiefComplaint"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Chief complaint"
                    value={field.value}
                    onChange={field.onChange}
                    placeholder="Reason for visit…"
                  />
                )}
              />
              <Controller
                name="historyPresentIllness"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="History of present illness"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="pastOcularHistory"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Past ocular / surgical history"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="vaOdDistance">VA OD (distance)</Label>
                <Input id="vaOdDistance" {...register("vaOdDistance")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vaOsDistance">VA OS (distance)</Label>
                <Input id="vaOsDistance" {...register("vaOsDistance")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vaOdNear">VA OD (near)</Label>
                <Input id="vaOdNear" {...register("vaOdNear")} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vaOsNear">VA OS (near)</Label>
                <Input id="vaOsNear" {...register("vaOsNear")} />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="iopOd">IOP OD (mmHg)</Label>
                  <Input id="iopOd" {...register("iopOd")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="iopOs">IOP OS (mmHg)</Label>
                  <Input id="iopOs" {...register("iopOs")} />
                </div>
              </div>
              <Controller
                name="pupils"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Pupils / RAPD notes"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
          )}

          {step === 3 && (
            <Controller
              name="anteriorSegment"
              control={control}
              render={({ field }) => (
                <SimpleRichTextEditor
                  label="Anterior segment (lids, conjunctiva, cornea, AC)"
                  value={field.value}
                  onChange={field.onChange}
                />
              )}
            />
          )}

          {step === 4 && (
            <div className="space-y-4">
              <Controller
                name="slitLampNotes"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Slit lamp — additional notes"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="posteriorSegment"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Posterior segment / fundus"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
          )}

          {step === 5 && (
            <div className="space-y-6">
              <div className="space-y-3">
                <Label className="text-base">Working diagnoses</Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {diagnosisKeys.map((key) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <Controller
                        name={key}
                        control={control}
                        render={({ field }) => (
                          <Checkbox
                            checked={field.value}
                            onCheckedChange={(v) =>
                              field.onChange(v === true)
                            }
                          />
                        )}
                      />
                      {DX_LABELS[key]}
                    </label>
                  ))}
                </div>
              </div>
              <Controller
                name="diagnosisFreeText"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Diagnosis (free text)"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="plan"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Plan"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <Controller
                name="followUp"
                control={control}
                render={({ field }) => (
                  <SimpleRichTextEditor
                    label="Follow-up"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            <ChevronLeft className="mr-1 size-4" />
            Back
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={step >= STEPS.length - 1}
            onClick={() =>
              setStep((s) => Math.min(STEPS.length - 1, s + 1))
            }
          >
            Next
            <ChevronRight className="ml-1 size-4" />
          </Button>
        </div>
        <Button type="submit">Save examination</Button>
      </div>
    </form>
  );
}
