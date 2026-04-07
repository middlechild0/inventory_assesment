"use client";

import { Badge } from "@visyx/ui/badge";
import { Button } from "@visyx/ui/button";
import type { ClinicalTemplateStep } from "./types";

type StepNavigationProps = {
  steps: ClinicalTemplateStep[];
  currentDepartmentCode: string;
  activeDepartmentCode: string;
  savedDepartmentCodes?: Set<string>;
  onSelectStep: (departmentCode: string) => void;
};

export function StepNavigation({
  steps,
  currentDepartmentCode,
  activeDepartmentCode,
  savedDepartmentCodes,
  onSelectStep,
}: StepNavigationProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {steps.map((s, idx) => {
        const isCurrent = s.departmentCode === currentDepartmentCode;
        const isActive = s.departmentCode === activeDepartmentCode;
        const isSaved = savedDepartmentCodes?.has(s.departmentCode) ?? false;
        return (
          <Button
            key={s.departmentCode}
            type="button"
            variant={isActive ? "default" : "outline"}
            size="sm"
            className="rounded-full"
            onClick={() => onSelectStep(s.departmentCode)}
          >
            <span>
              {idx + 1}. {s.departmentCode}
            </span>
            {isSaved ? (
              <Badge className="ml-2 bg-green-600 text-white hover:bg-green-600">
                Saved
              </Badge>
            ) : (
              <Badge className="ml-2 bg-yellow-500 text-black hover:bg-yellow-500">
                Pending
              </Badge>
            )}
            {isCurrent ? <Badge variant="outline">Current</Badge> : null}
          </Button>
        );
      })}
    </div>
  );
}
