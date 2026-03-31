"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@visyx/ui/button";
import { Calendar } from "@visyx/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@visyx/ui/card";
import { Checkbox } from "@visyx/ui/checkbox";
import { cn } from "@visyx/ui/cn";
import { Input } from "@visyx/ui/input";
import { Label } from "@visyx/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@visyx/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@visyx/ui/select";
import { format } from "date-fns";
import { CalendarDays } from "lucide-react";
import * as React from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { SimpleRichTextEditor } from "@/components/rich-text";

type ClinicalFieldType =
  | "text"
  | "textarea"
  | "richtext"
  | "checkbox"
  | "select";

export type ClinicalTemplateField = {
  key: string;
  label: string;
  type: ClinicalFieldType;
  placeholder?: string;
  options?: string[];
  required?: boolean;
};

export type ClinicalTemplateSchema = {
  fields: ClinicalTemplateField[];
};

export type ClinicalTemplateDefinition = {
  departmentCode?: string;
  name?: string;
  // Stored in DB as JSONB, validated/coerced at runtime by this renderer.
  schema: unknown;
};

export type ClinicalTemplateStep = {
  departmentCode: string;
  template: ClinicalTemplateDefinition | null;
};

type ClinicalFormRendererProps = {
  steps: ClinicalTemplateStep[];
  currentStepIndex: number;
  /**
   * Current saved submissions for each step (used for read-only rendering and as
   * the editable step's initial values).
   */
  initialDataByDepartmentCode?: Record<
    string,
    Record<string, unknown> | undefined
  >;
  onSave: (payload: {
    departmentCode: string;
    data: Record<string, unknown>;
  }) => Promise<void> | void;
};

function coerceTemplateSchema(
  template: ClinicalTemplateDefinition | null,
): ClinicalTemplateSchema | null {
  if (!template) return null;
  const schema = template.schema as any;
  if (!schema || typeof schema !== "object") return null;
  if (!Array.isArray(schema.fields)) return null;
  const fields = schema.fields.filter(
    (f: any) => typeof f?.key === "string" && typeof f?.label === "string",
  );
  return { fields };
}

function getFallbackSchema(): ClinicalTemplateSchema {
  return {
    fields: [
      {
        key: "notes",
        label: "Notes",
        type: "richtext",
        placeholder: "Add notes…",
      },
    ],
  };
}

function buildZodShape(fields: ClinicalTemplateField[]) {
  const shape: Record<string, z.ZodTypeAny> = {};

  for (const field of fields) {
    if (field.type === "checkbox") {
      shape[field.key] = z.boolean();
      continue;
    }

    shape[field.key] = z.string();
  }

  return z.object(shape);
}

function getDefaultValueForField(
  field: ClinicalTemplateField,
  existing?: unknown,
) {
  const v = existing as any;
  if (v !== undefined && v !== null) return v;
  if (field.type === "checkbox") return false;
  return "";
}

export function ClinicalFormRenderer({
  steps,
  currentStepIndex,
  initialDataByDepartmentCode,
  onSave,
}: ClinicalFormRendererProps) {
  const currentDepartmentCode = steps[currentStepIndex]?.departmentCode ?? "";
  const isReceptionStage = currentDepartmentCode === "RECEPTION";

  const visibleSteps = React.useMemo(() => {
    if (!isReceptionStage) return steps;
    // Reception should only see their own stage + cashier stage.
    return steps.filter(
      (step) =>
        step.departmentCode === "RECEPTION" ||
        step.departmentCode === "CASHIER",
    );
  }, [isReceptionStage, steps]);

  const [activeDepartmentCode, setActiveDepartmentCode] =
    React.useState<string>(visibleSteps[0]?.departmentCode ?? "");

  React.useEffect(() => {
    if (!visibleSteps.length) {
      setActiveDepartmentCode("");
      return;
    }
    const hasActive = visibleSteps.some(
      (s) => s.departmentCode === activeDepartmentCode,
    );
    if (!hasActive) {
      setActiveDepartmentCode(visibleSteps[0]!.departmentCode);
    }
  }, [activeDepartmentCode, visibleSteps]);

  const editableStep =
    visibleSteps.find((s) => s.departmentCode === activeDepartmentCode) ?? null;
  const editableTemplateSchema = React.useMemo(
    () =>
      coerceTemplateSchema(editableStep ? editableStep.template : null) ??
      getFallbackSchema(),
    [editableStep?.departmentCode, editableStep?.template],
  );

  type EditableValues = Record<string, unknown>;
  const defaultValues = React.useMemo(() => {
    const departmentCode = editableStep?.departmentCode;
    const existing = departmentCode
      ? initialDataByDepartmentCode?.[departmentCode]
      : undefined;
    const out: EditableValues = {};
    for (const field of editableTemplateSchema.fields) {
      out[field.key] = getDefaultValueForField(field, existing?.[field.key]);
    }
    return out;
  }, [
    editableStep?.departmentCode,
    editableTemplateSchema,
    initialDataByDepartmentCode,
  ]);

  const formSchema = React.useMemo(
    () => buildZodShape(editableTemplateSchema.fields),
    [editableTemplateSchema],
  );

  const form = useForm<EditableValues>({
    resolver: zodResolver(formSchema),
    defaultValues,
    mode: "onBlur",
  });

  // When templates/initial data changes, ensure the editable form resets.
  React.useEffect(() => {
    form.reset(defaultValues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formSchema, defaultValues, editableStep?.departmentCode]);

  const handleSave = form.handleSubmit(async (values) => {
    if (!editableStep) return;
    const data: Record<string, unknown> = {};
    for (const field of editableTemplateSchema.fields) {
      data[field.key] = values[field.key];
    }
    await onSave({
      departmentCode: editableStep.departmentCode,
      data,
    });
  });

  const currentEditableDepartmentCode = editableStep?.departmentCode;

  return (
    <div className="space-y-4">
      {visibleSteps.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            No visible steps for the current access rules.
          </CardContent>
        </Card>
      ) : null}

      {/* Step navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {visibleSteps.map((s, idx) => {
          const isCurrent = s.departmentCode === currentDepartmentCode;
          const isActive = s.departmentCode === activeDepartmentCode;
          return (
            <Button
              key={s.departmentCode}
              type="button"
              variant={isActive ? "default" : "outline"}
              size="sm"
              className="rounded-full"
              onClick={() => setActiveDepartmentCode(s.departmentCode)}
            >
              {idx + 1}. {s.departmentCode}
              {isCurrent ? " *" : ""}
            </Button>
          );
        })}
      </div>

      {editableStep && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Editing: {currentEditableDepartmentCode}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleSave} className="space-y-6">
              <div className="flex flex-wrap gap-3">
                {editableTemplateSchema.fields.map((field) => {
                  const fieldKey = field.key;
                  if (field.type === "checkbox") {
                    return (
                      <label
                        key={fieldKey}
                        htmlFor={fieldKey}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-md border px-3 py-2",
                          "sm:w-[calc(50%-0.5rem)]",
                          "cursor-pointer transition-colors hover:bg-muted/40",
                        )}
                      >
                        <Controller
                          name={fieldKey}
                          control={form.control}
                          render={({ field: rhfField }) => (
                            <Checkbox
                              id={fieldKey}
                              checked={rhfField.value === true}
                              onCheckedChange={(v) =>
                                rhfField.onChange(v === true)
                              }
                              className="data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                            />
                          )}
                        />
                        <Label
                          htmlFor={fieldKey}
                          className="cursor-pointer select-none text-sm"
                        >
                          {field.label}
                        </Label>
                      </label>
                    );
                  }

                  if (field.type === "select") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <div className="w-full space-y-2" key={fieldKey}>
                            <Label htmlFor={fieldKey}>{field.label}</Label>
                            <Select
                              value={
                                typeof rhfField.value === "string"
                                  ? rhfField.value
                                  : ""
                              }
                              onValueChange={(v) => rhfField.onChange(v)}
                            >
                              <SelectTrigger
                                id={fieldKey}
                                className="bg-background"
                              >
                                <SelectValue
                                  placeholder={field.placeholder ?? "Select…"}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {(field.options ?? []).map((opt) => (
                                  <SelectItem key={opt} value={opt}>
                                    {opt}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      />
                    );
                  }

                  if (field.type === "richtext" || field.type === "textarea") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <div className="w-full">
                            <SimpleRichTextEditor
                              id={fieldKey}
                              label={field.label}
                              value={
                                typeof rhfField.value === "string"
                                  ? rhfField.value
                                  : ""
                              }
                              onChange={rhfField.onChange}
                              placeholder={field.placeholder}
                            />
                          </div>
                        )}
                      />
                    );
                  }

                  if (field.type === "text" && fieldKey === "followUpDate") {
                    return (
                      <Controller
                        key={fieldKey}
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => {
                          const rawValue =
                            typeof rhfField.value === "string"
                              ? rhfField.value
                              : "";
                          const selectedDate = rawValue
                            ? new Date(rawValue)
                            : undefined;
                          const validSelectedDate =
                            selectedDate &&
                            !Number.isNaN(selectedDate.getTime())
                              ? selectedDate
                              : undefined;

                          return (
                            <div className="w-full space-y-2">
                              <Label htmlFor={fieldKey}>{field.label}</Label>
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    id={fieldKey}
                                    type="button"
                                    variant="outline"
                                    className={cn(
                                      "w-full justify-start text-left font-normal bg-background",
                                      !validSelectedDate &&
                                        "text-muted-foreground",
                                    )}
                                  >
                                    <CalendarDays className="mr-2 h-4 w-4" />
                                    {validSelectedDate
                                      ? format(validSelectedDate, "PPP")
                                      : "Pick a follow-up date"}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent
                                  className="w-auto p-0"
                                  align="start"
                                >
                                  <Calendar
                                    mode="single"
                                    selected={validSelectedDate}
                                    onSelect={(date) => {
                                      if (!date) {
                                        rhfField.onChange("");
                                        return;
                                      }
                                      rhfField.onChange(
                                        format(date, "yyyy-MM-dd"),
                                      );
                                    }}
                                    initialFocus
                                  />
                                </PopoverContent>
                              </Popover>
                            </div>
                          );
                        }}
                      />
                    );
                  }

                  return (
                    <div key={fieldKey} className="w-full space-y-2">
                      <Label htmlFor={fieldKey}>{field.label}</Label>
                      <Controller
                        name={fieldKey}
                        control={form.control}
                        render={({ field: rhfField }) => (
                          <Input
                            id={fieldKey}
                            className="bg-background"
                            placeholder={field.placeholder}
                            value={
                              typeof rhfField.value === "string"
                                ? rhfField.value
                                : ""
                            }
                            onChange={(e) => rhfField.onChange(e.target.value)}
                          />
                        )}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-sm text-muted-foreground">
                  {isReceptionStage
                    ? "Reception can work on Reception and Cashier stages only."
                    : "All visible stages are editable."}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (editableStep) {
                        setActiveDepartmentCode(editableStep.departmentCode);
                      }
                      form.reset(defaultValues);
                    }}
                  >
                    Reset
                  </Button>
                  <Button type="submit">Save</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
